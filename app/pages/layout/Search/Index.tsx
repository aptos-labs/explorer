import {Autocomplete, useTheme} from "@mui/material";
import {useQueryClient} from "@tanstack/react-query";
import {useCallback, useEffect, useRef, useState} from "react";
import {useGetCoinList} from "../../../api/hooks/useGetCoinList";
import {sendToGTM} from "../../../api/hooks/useGoogleTagManager";
import {GTMEvents} from "../../../dataConstants";
import {
  useNetworkName,
  useNetworkValue,
  useSdkV2Client,
} from "../../../global-config";
import {useTranslation} from "../../../i18n";
import {
  useAugmentToWithGlobalSearchParams,
  useNavigate,
} from "../../../routing";
import {
  getLocalStorageWithExpiry,
  setLocalStorageWithExpiry,
} from "../../../utils/cacheManager";
import {addRecentSearch} from "../../Search/recentSearches";
import SearchInput from "./SearchInput";
import {SearchResultGroupHeader, SearchResultRow} from "./SearchResultRow";
import {SEARCH_DEBOUNCE_MS} from "./searchConstants";
import {
  createFallbackAddressResult,
  detectInputType,
  filterSearchResults,
  getSearchCacheKey,
  groupSearchResults,
  handleAddress,
  handleAnsName,
  handleBlockHeightOrVersion,
  handleCoin,
  handleCoinLookup,
  handleEmojiCoinLookup,
  handleLabelLookup,
  handleTransaction,
  isDefinitiveResult,
  NotFoundResult,
  normalizeSearchInput,
  type SearchResult,
} from "./searchUtils";
import {useSearchShortcut} from "./useSearchShortcut";

// Re-export for backward compatibility
export type {SearchResult};
export {NotFoundResult};

type SearchMode = "idle" | "typing" | "loading" | "results";

interface HeaderSearchProps {
  /**
   * When provided (e.g. from a `?search=` URL parameter), the search box is
   * pre-populated with this value and the search fires automatically. If the
   * query resolves to exactly one selectable result the component navigates
   * there without any user interaction — useful for AI/LLM-generated links.
   */
  initialSearch?: string;
}

export default function HeaderSearch({initialSearch}: HeaderSearchProps) {
  const theme = useTheme();
  const {t} = useTranslation();
  const navigate = useNavigate();
  const networkName = useNetworkName();
  const networkValue = useNetworkValue();
  const sdkV2Client = useSdkV2Client();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<SearchMode>("idle");
  const [inputValue, setInputValue] = useState<string>("");
  const [options, setOptions] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedOption, setSelectedOption] = useState<SearchResult | null>(
    null,
  );
  // Track whether the current search was URL-initiated so we can auto-navigate
  // on a single definitive result without disrupting manual keyboard searches.
  const isUrlInitiatedRef = useRef(false);
  const augmentToWithGlobalSearchParams = useAugmentToWithGlobalSearchParams();

  const [searchActivated, setSearchActivated] = useState(
    Boolean(initialSearch?.trim()),
  );
  const coinList = useGetCoinList({
    enabled: searchActivated || inputValue.trim().length > 0,
  });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightRequestsRef = useRef<Set<string>>(new Set());
  // Capture the initial search value in a ref so the mount-only effect below
  // can read it without creating a stale-closure lint warning.
  const initialSearchRef = useRef(initialSearch);

  useSearchShortcut(inputRef);

  // Seed the search box from the URL ?search= parameter on first render.
  // Setting inputValue here triggers the existing debounce effect below.
  useEffect(() => {
    const value = initialSearchRef.current?.trim();
    if (value) {
      isUrlInitiatedRef.current = true;
      setMode("typing");
      setInputValue(value);
    }
  }, []); // Intentionally fires only on mount; value is stable via ref.

  // Ref to store the latest fetchData function to avoid stale closures in debounce effect
  const fetchDataRef = useRef<
    (searchText: string, signal: AbortSignal) => Promise<void>
  >(() => Promise.resolve());

  const finalizeResults = useCallback(
    async (
      filteredResults: SearchResult[],
      searchText: string,
      cacheKey: string,
    ) => {
      const results = filteredResults.map((result) => {
        if (result.to) {
          return {...result, to: augmentToWithGlobalSearchParams(result.to)};
        }
        return result;
      });

      // Cache results
      const hasTransactionsOrBlocks = results.some(
        (r) => r.label.startsWith("Transaction") || r.label.startsWith("Block"),
      );
      // We cache pure transaction/block result sets longer than everything else.
      // Mixed result sets (e.g. transactions + accounts) and non-transaction results
      // use the shorter TTL to avoid stale, frequently-changing data.
      const hasOnlyTransactionsOrBlocks =
        hasTransactionsOrBlocks &&
        results.every(
          (r) =>
            r.label.startsWith("Transaction") || r.label.startsWith("Block"),
        );

      const cacheTTL = hasOnlyTransactionsOrBlocks
        ? 60 * 60 * 1000 // 1 hour for pure transaction/block results
        : 5 * 60 * 1000; // 5 minutes for accounts/addresses/coins or mixed results
      setLocalStorageWithExpiry(cacheKey, results, cacheTTL);

      // Performance tracking
      const searchPerformanceStart = `${GTMEvents.SEARCH_STATS} start`;
      const searchPerformanceEnd = `${GTMEvents.SEARCH_STATS} end`;
      window.performance.mark(searchPerformanceEnd);
      sendToGTM({
        dataLayer: {
          event: GTMEvents.SEARCH_STATS,
          network: networkName,
          searchText: searchText,
          searchResult: results.length === 0 ? "notFound" : "success",
          duration: window.performance.measure(
            GTMEvents.SEARCH_STATS,
            searchPerformanceStart,
            searchPerformanceEnd,
          ).duration,
        },
      });

      if (results.length === 0) {
        results.push(NotFoundResult);
      }

      // When the search was triggered by a ?search= URL parameter and there is
      // exactly one navigable (non-header, non-not-found) result, go there
      // directly without displaying the dropdown.
      const navigableResults = results.filter(
        (r) => r.to && !r.isGroupHeader && r !== NotFoundResult,
      );
      const destination =
        navigableResults.length === 1 ? navigableResults[0].to : undefined;
      if (isUrlInitiatedRef.current && destination) {
        isUrlInitiatedRef.current = false;
        navigate({to: destination});
        return;
      }

      setOptions(results);
      setMode("idle");
      setOpen(true);
    },
    [augmentToWithGlobalSearchParams, navigate, networkName],
  );

  const fetchData = useCallback(
    async (searchText: string, signal: AbortSignal) => {
      if (signal.aborted) return;

      // Check cache first
      const normalizedInput = normalizeSearchInput(searchText);
      const cacheKey = getSearchCacheKey(networkName, normalizedInput);
      const cachedResults = getLocalStorageWithExpiry<SearchResult[]>(cacheKey);

      if (cachedResults && cachedResults.length > 0) {
        // Apply grouping to cached results as well
        const groupedCachedResults = groupSearchResults(cachedResults);
        const results = groupedCachedResults.map((result) => {
          if (result.to) {
            return {...result, to: augmentToWithGlobalSearchParams(result.to)};
          }
          return result;
        });
        setOptions(results);
        setMode("idle");
        setOpen(true);
        return;
      }

      // Check for duplicate in-flight requests
      if (inFlightRequestsRef.current.has(normalizedInput)) {
        return;
      }
      inFlightRequestsRef.current.add(normalizedInput);

      setMode("loading");
      const searchPerformanceStart = `${GTMEvents.SEARCH_STATS} start`;
      window.performance.mark(searchPerformanceStart);

      try {
        // Normalize search text
        let normalizedSearchText = searchText;
        if (normalizedSearchText.endsWith(".petra")) {
          normalizedSearchText = `${normalizedSearchText}.apt`;
        }

        // Detect input type for optimized query strategy
        const inputType = detectInputType(normalizedSearchText);
        const resultsList: (SearchResult | null)[] = [];

        // Priority-based query execution
        if (inputType.isAnsName) {
          // ANS name lookup
          const result = await handleAnsName(
            normalizedSearchText,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          if (result) {
            resultsList.push(result);
            // ANS names are definitive, can early exit
            if (isDefinitiveResult(result)) {
              const finalResults = filterSearchResults(resultsList);
              const groupedResults = groupSearchResults(finalResults);
              await finalizeResults(
                groupedResults,
                normalizedSearchText,
                cacheKey,
              );
              return;
            }
          }
        } else if (inputType.isStruct) {
          // Struct type (coin)
          const coinResults = handleCoinLookup(
            normalizedSearchText,
            coinList?.data?.data,
          );
          resultsList.push(...coinResults);
          const coinResult = await handleCoin(
            normalizedSearchText,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          if (coinResult) {
            resultsList.push(coinResult);
          }
        } else if (inputType.isValidBlockHeightOrVer) {
          // Block height or version
          const blockResults = await handleBlockHeightOrVersion(
            normalizedSearchText,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          resultsList.push(...blockResults);
          // Check for early termination
          const definitiveResult = resultsList.find(isDefinitiveResult);
          if (definitiveResult) {
            const finalResults = filterSearchResults(resultsList);
            const groupedResults = groupSearchResults(finalResults);
            await finalizeResults(
              groupedResults,
              normalizedSearchText,
              cacheKey,
            );
            return;
          }
        } else if (inputType.is32Hex) {
          // 32-byte hex (transaction hash or address). Check transaction hash
          // first so valid transaction hashes skip 3 guaranteed-404 address/FA/object probes.
          const txnResult = await handleTransaction(
            normalizedSearchText,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          if (txnResult) {
            resultsList.push(txnResult);
          } else {
            const addressResults = await handleAddress(
              normalizedSearchText,
              sdkV2Client,
              queryClient,
              networkValue,
              signal,
            );
            if (signal.aborted) return;
            resultsList.push(...addressResults);
          }

          // Coin lookup (fast, no API call)
          const coinResults = handleCoinLookup(
            normalizedSearchText,
            coinList?.data?.data,
          );
          resultsList.push(...coinResults);
        } else if (inputType.isValidAccountAddr) {
          // Valid account address
          const addressResults = await handleAddress(
            normalizedSearchText,
            sdkV2Client,
            queryClient,
            networkValue,
            signal,
          );
          if (signal.aborted) return;
          resultsList.push(...addressResults);

          // Coin lookup
          const coinResults = handleCoinLookup(
            normalizedSearchText,
            coinList?.data?.data,
          );
          resultsList.push(...coinResults);
        } else if (inputType.isEmoji) {
          // Emoji coin lookup
          const emojiResults = await handleEmojiCoinLookup(
            normalizedSearchText,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          resultsList.push(...emojiResults);
        } else if (inputType.isGeneric) {
          // Generic search - try fast lookups first
          const coinResults = handleCoinLookup(
            normalizedSearchText,
            coinList?.data?.data,
          );
          resultsList.push(...coinResults);

          const labelResults = handleLabelLookup(
            normalizedSearchText,
            networkName,
          );
          resultsList.push(...labelResults);
        }

        // Filter and deduplicate results
        let filteredResults = filterSearchResults(resultsList);

        // If we still have no results but the input is a valid address,
        // allow navigating to the account page even if the account has no data yet.
        if (
          filteredResults.length === 0 &&
          (inputType.is32Hex || inputType.isValidAccountAddr)
        ) {
          const fallbackAddressResult =
            createFallbackAddressResult(normalizedSearchText);
          if (fallbackAddressResult) {
            filteredResults = [fallbackAddressResult];
          }
        }

        // Group results by asset type
        const groupedResults = groupSearchResults(filteredResults);

        await finalizeResults(groupedResults, normalizedSearchText, cacheKey);
      } catch (error) {
        if (signal.aborted) return;
        console.error("Search error:", error);
        setOptions([NotFoundResult]);
        setMode("idle");
        setOpen(true);
      } finally {
        inFlightRequestsRef.current.delete(normalizedInput);
      }
    },
    [
      networkName,
      sdkV2Client,
      queryClient,
      networkValue,
      coinList?.data?.data,
      augmentToWithGlobalSearchParams,
      finalizeResults,
    ],
  );

  // Keep fetchDataRef updated with the latest fetchData
  useEffect(() => {
    fetchDataRef.current = fetchData;
  }, [fetchData]);

  // Debounced search effect
  useEffect(() => {
    // Abort previous request when input changes
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    let timer: ReturnType<typeof setTimeout>;

    if (inputValue.trim().length > 0) {
      timer = setTimeout(() => {
        fetchDataRef.current(inputValue.trim(), abortController.signal);
      }, SEARCH_DEBOUNCE_MS);
    }

    return () => {
      clearTimeout(timer);
      abortController.abort();
    };
  }, [inputValue]);

  return (
    <Autocomplete
      open={open}
      sx={{
        mb: {sm: 1, md: 2},
        flexGrow: 1,
        width: "100%",
        "&.MuiAutocomplete-root .MuiFilledInput-root": {
          py: 1.5,
          px: 2,
        },
        "&.MuiAutocomplete-root .MuiFormHelperText-root": {
          opacity: "0",
          mt: 0.5,
          mb: 0,
          fontFamily: theme.typography.fontFamily,
          fontWeight: "light",
        },
        "&.Mui-focused .MuiFormHelperText-root": {
          opacity: "0.6",
        },
      }}
      autoHighlight
      handleHomeEndKeys
      forcePopupIcon={false}
      selectOnFocus={true}
      clearOnBlur={false}
      autoSelect={false}
      getOptionLabel={() => ""}
      filterOptions={(x) => x.filter((x) => !!x)}
      getOptionDisabled={(option) => option.isGroupHeader === true}
      options={options}
      inputValue={inputValue}
      onFocus={() => setSearchActivated(true)}
      onInputChange={(event, newInputValue, reason) => {
        setOpen(false);
        setSelectedOption(null);
        if (reason !== "reset" && event?.type !== "blur") {
          if (newInputValue.trim().length > 0) {
            setSearchActivated(true);
          }
          setOptions([]);
          setMode(newInputValue.trim().length === 0 ? "idle" : "typing");
          setInputValue(newInputValue);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          // Skip group headers when navigating
          const selectableOption = options.find(
            (opt) => opt.to && !opt.isGroupHeader,
          );
          const chosen = selectedOption?.to ? selectedOption : selectableOption;
          if (chosen?.to) {
            setOpen(false);
            const displayLabel = chosen.labelKey
              ? t(chosen.labelKey, chosen.labelVars)
              : chosen.label;
            addRecentSearch(networkName, displayLabel, chosen.to.split("?")[0]);
            navigate({to: chosen.to});
          }
          event.preventDefault();
        }
      }}
      onClose={() => setOpen(false)}
      renderInput={(params) => {
        return (
          <SearchInput
            {...params}
            inputRef={inputRef}
            hasValue={inputValue.length > 0}
            onClear={() => {
              setInputValue("");
              setOptions([]);
              setSelectedOption(null);
              setMode("idle");
              setOpen(false);
              inputRef.current?.focus();
            }}
            loading={mode === "loading" || mode === "typing"}
          />
        );
      }}
      renderOption={(props, option) => {
        if (option.isGroupHeader) {
          // Don't spread props for group headers - render as non-interactive divider
          return (
            <li
              key={props.id}
              role="presentation"
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                cursor: "default",
              }}
            >
              <SearchResultGroupHeader
                label={option.label}
                labelKey={option.labelKey}
              />
            </li>
          );
        }
        return (
          <li {...props} key={props.id} style={{padding: 0}}>
            <SearchResultRow
              result={option}
              onSelect={(selected) => {
                if (!selected.to) return;
                const displayLabel = selected.labelKey
                  ? t(selected.labelKey, selected.labelVars)
                  : selected.label;
                addRecentSearch(
                  networkName,
                  displayLabel,
                  selected.to.split("?")[0],
                );
              }}
            />
          </li>
        );
      }}
      onHighlightChange={(_event, option) => {
        if (option !== null && !option.isGroupHeader) {
          setSelectedOption({...option});
        } else {
          setSelectedOption(null);
        }
      }}
    />
  );
}
