/**
 * SearchWithResults — self-contained search input + inline result list.
 *
 * Used on the landing page (/): seeds from the `?search=` URL parameter and
 * calls `onResultsChange` so the page can hide its CTAs while results show.
 *
 * Shares its input tokens (placeholder, helper text, debounce, font, icon
 * color) and its result-row / group-header presentation with the per-page
 * header autocomplete (`app/pages/layout/Search/Index.tsx`) so the two search
 * surfaces stay visually consistent.
 */

import ClearIcon from "@mui/icons-material/Clear";
import HistoryIcon from "@mui/icons-material/History";
import SearchIcon from "@mui/icons-material/Search";
import {
  Box,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {useQueryClient} from "@tanstack/react-query";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useGetCoinList} from "../../api/hooks/useGetCoinList";
import {Surface} from "../../components/ui";
import {
  useNetworkName,
  useNetworkValue,
  useSdkV2Client,
} from "../../global-config/GlobalConfig";
import {useTranslation} from "../../i18n";
import {useAugmentToWithGlobalSearchParams, useNavigate} from "../../routing";
import {radii} from "../../themes/tokens";
import {fontFamilyMono} from "../../themes/typography";
import {
  getLocalStorageWithExpiry,
  setLocalStorageWithExpiry,
} from "../../utils/cacheManager";
import SearchHelperText from "../layout/Search/SearchHelperText";
import {
  SearchResultGroupHeader,
  SearchResultRow,
} from "../layout/Search/SearchResultRow";
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_ICON_COLOR,
  SEARCH_INPUT_FONT_SIZE,
} from "../layout/Search/searchConstants";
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
  NotFoundResult,
  normalizeSearchInput,
  type SearchResult,
} from "../layout/Search/searchUtils";
import {useSearchShortcut} from "../layout/Search/useSearchShortcut";
import {
  addRecentSearch,
  getRecentSearches,
  type RecentSearchItem,
  removeRecentSearch,
} from "./recentSearches";

// ─── Props ────────────────────────────────────────────────────────────────────

interface SearchWithResultsProps {
  /** Pre-populate the search box and fire an immediate search. */
  initialQuery?: string;
  /**
   * Called when the visible result state changes.
   * `true` = results (or a "no results" message) are displayed.
   * Lets the parent conditionally show/hide surrounding content.
   */
  onResultsChange?: (hasResults: boolean) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function SearchWithResults({
  initialQuery,
  onResultsChange,
}: SearchWithResultsProps) {
  const navigate = useNavigate();
  const networkName = useNetworkName();
  const networkValue = useNetworkValue();
  const sdkV2Client = useSdkV2Client();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState(initialQuery ?? "");
  const [searchActivated, setSearchActivated] = useState(
    Boolean(initialQuery?.trim()),
  );
  const coinList = useGetCoinList({
    enabled: searchActivated || query.trim().length > 0,
  });
  const coinListData = coinList?.data?.data;
  const coinListDataRef = useRef(coinListData);
  coinListDataRef.current = coinListData;
  const augmentToWithGlobalSearchParams = useAugmentToWithGlobalSearchParams();
  const {t} = useTranslation();

  const [rpcResults, setRpcResults] = useState<SearchResult[]>([]);
  const [rpcQuery, setRpcQuery] = useState<string>("");
  const [status, setStatus] = useState<"idle" | "loading" | "done">("idle");
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>([]);

  const results = useMemo<SearchResult[]>(() => {
    if (status !== "done" || !rpcQuery) return [];
    let normalized = rpcQuery;
    if (normalized.endsWith(".petra")) normalized = `${normalized}.apt`;
    const inputType = detectInputType(normalized);

    const combined: (SearchResult | null)[] = [...rpcResults];
    if (
      inputType.isStruct ||
      inputType.is32Hex ||
      inputType.isValidAccountAddr ||
      inputType.isGeneric
    ) {
      combined.push(...handleCoinLookup(normalized, coinListData));
    }

    let filtered = filterSearchResults(combined);
    if (
      filtered.length === 0 &&
      (inputType.is32Hex || inputType.isValidAccountAddr)
    ) {
      const fallback = createFallbackAddressResult(normalized);
      if (fallback) filtered = [fallback];
    }

    const grouped = groupSearchResults(filtered);
    return (grouped.length > 0 ? grouped : [NotFoundResult]).map((r) =>
      r.to ? {...r, to: augmentToWithGlobalSearchParams(r.to)} : r,
    );
  }, [
    status,
    rpcQuery,
    rpcResults,
    coinListData,
    augmentToWithGlobalSearchParams,
  ]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());
  const initialQueryRef = useRef(initialQuery);
  const navigateOnResolveRef = useRef(false);

  useSearchShortcut(inputRef);

  useEffect(() => {
    setRecentSearches(getRecentSearches(networkName));
  }, [networkName]);

  const recordSelection = useCallback(
    (result: SearchResult) => {
      if (!result.to) return;
      const cleanPath = result.to.split("?")[0];
      const displayLabel = result.labelKey
        ? t(result.labelKey, result.labelVars)
        : result.label;
      setRecentSearches(addRecentSearch(networkName, displayLabel, cleanPath));
    },
    [networkName, t],
  );

  const hasResults =
    results.length > 0 &&
    !(results.length === 1 && results[0] === NotFoundResult);
  const isEmpty =
    status === "done" && results.length === 1 && results[0] === NotFoundResult;

  useEffect(() => {
    onResultsChange?.(hasResults || isEmpty);
  }, [hasResults, isEmpty, onResultsChange]);

  // Seed from initialQuery on mount
  useEffect(() => {
    const value = initialQueryRef.current?.trim();
    if (value) {
      setStatus("loading");
      setQuery(value);
    }
  }, []);

  const runSearch = useCallback(
    async (searchText: string, signal: AbortSignal) => {
      if (signal.aborted || !searchText.trim()) return;

      const normalizedInput = normalizeSearchInput(searchText);
      const cacheKey = getSearchCacheKey(networkName, normalizedInput);

      const cached = getLocalStorageWithExpiry<SearchResult[]>(cacheKey);
      if (cached && cached.length > 0) {
        setRpcResults(cached);
        setRpcQuery(searchText);
        setStatus("done");
        return;
      }

      if (inFlightRef.current.has(normalizedInput)) return;
      inFlightRef.current.add(normalizedInput);
      setStatus("loading");

      try {
        let normalized = searchText;
        if (normalized.endsWith(".petra")) normalized = `${normalized}.apt`;

        const inputType = detectInputType(normalized);
        const resultsList: (SearchResult | null)[] = [];

        if (inputType.isAnsName) {
          const r = await handleAnsName(normalized, sdkV2Client, signal);
          if (signal.aborted) return;
          if (r) resultsList.push(r);
        } else if (inputType.isStruct) {
          const r = await handleCoin(normalized, sdkV2Client, signal);
          if (signal.aborted) return;
          if (r) resultsList.push(r);
        } else if (inputType.isValidBlockHeightOrVer) {
          const blockResults = await handleBlockHeightOrVersion(
            normalized,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          resultsList.push(...blockResults);
        } else if (inputType.is32Hex) {
          // Check transaction hash first so valid txn hashes do not fire 3
          // guaranteed-404 address/object/FA probes in parallel.
          const txnResult = await handleTransaction(
            normalized,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          if (txnResult) {
            resultsList.push(txnResult);
          } else {
            const addressResults = await handleAddress(
              normalized,
              sdkV2Client,
              queryClient,
              networkValue,
              signal,
            );
            if (signal.aborted) return;
            resultsList.push(...addressResults);
          }
        } else if (inputType.isValidAccountAddr) {
          const addressResults = await handleAddress(
            normalized,
            sdkV2Client,
            queryClient,
            networkValue,
            signal,
          );
          if (signal.aborted) return;
          resultsList.push(...addressResults);
        } else if (inputType.isEmoji) {
          const emojiResults = await handleEmojiCoinLookup(
            normalized,
            sdkV2Client,
            signal,
          );
          if (signal.aborted) return;
          resultsList.push(...emojiResults);
        } else if (inputType.isGeneric) {
          resultsList.push(...handleLabelLookup(normalized, networkName));
        }

        const nonNullRpc = resultsList.filter(
          (r): r is SearchResult => r !== null,
        );

        const combinedForCache: (SearchResult | null)[] = [...nonNullRpc];
        if (
          inputType.isStruct ||
          inputType.is32Hex ||
          inputType.isValidAccountAddr ||
          inputType.isGeneric
        ) {
          combinedForCache.push(
            ...handleCoinLookup(normalized, coinListDataRef.current),
          );
        }

        let filtered = filterSearchResults(combinedForCache);

        if (
          filtered.length === 0 &&
          (inputType.is32Hex || inputType.isValidAccountAddr)
        ) {
          const fallback = createFallbackAddressResult(normalized);
          if (fallback) filtered = [fallback];
        }

        const grouped = groupSearchResults(filtered);

        const ttl =
          grouped.length > 0 &&
          grouped.every(
            (r) =>
              r.label.startsWith("Transaction") || r.label.startsWith("Block"),
          )
            ? 60 * 60 * 1000
            : 5 * 60 * 1000;

        if (nonNullRpc.length > 0 && grouped.length > 0) {
          setLocalStorageWithExpiry(cacheKey, nonNullRpc, ttl);
        }

        const augmented = (grouped.length > 0 ? grouped : [NotFoundResult]).map(
          (r) => (r.to ? {...r, to: augmentToWithGlobalSearchParams(r.to)} : r),
        );

        setRpcResults(nonNullRpc);
        setRpcQuery(searchText);
        setActiveIndex(-1);
        setStatus("done");
        if (navigateOnResolveRef.current) {
          navigateOnResolveRef.current = false;
          const first = augmented.find((r) => r.to && !r.isGroupHeader);
          if (first?.to) {
            recordSelection(first);
            navigate({to: first.to});
          }
        }
      } catch (_err) {
        if (signal.aborted) return;
        navigateOnResolveRef.current = false;
        setRpcResults([]);
        setRpcQuery(searchText);
        setActiveIndex(-1);
        setStatus("done");
      } finally {
        inFlightRef.current.delete(normalizedInput);
      }
    },
    [
      networkName,
      networkValue,
      sdkV2Client,
      queryClient,
      augmentToWithGlobalSearchParams,
      navigate,
      recordSelection,
    ],
  );

  // Debounce, then fire search
  useEffect(() => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    navigateOnResolveRef.current = false;
    setActiveIndex(-1);

    const trimmed = query.trim();
    if (!trimmed) {
      setRpcResults([]);
      setRpcQuery("");
      setStatus("idle");
      return;
    }

    // Clear stale results immediately so Enter never navigates to a prior query
    setRpcResults([]);
    setRpcQuery("");
    setStatus("loading");

    const timer = setTimeout(() => {
      runSearch(trimmed, controller.signal);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, runSearch]);

  const selectableIndices = results.reduce<number[]>((acc, r, idx) => {
    if (r.to && !r.isGroupHeader) acc.push(idx);
    return acc;
  }, []);

  const handleClear = useCallback(() => {
    setQuery("");
    setRpcResults([]);
    setRpcQuery("");
    setActiveIndex(-1);
    setStatus("idle");
    inputRef.current?.focus();
  }, []);

  // Keyboard navigation: ArrowUp/ArrowDown, Escape, and Enter
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        if (query) {
          e.preventDefault();
          handleClear();
        }
        return;
      }

      if (e.key === "ArrowDown" && selectableIndices.length > 0) {
        e.preventDefault();
        const currentPos = selectableIndices.indexOf(activeIndex);
        const nextPos =
          currentPos < 0 || currentPos >= selectableIndices.length - 1
            ? 0
            : currentPos + 1;
        setActiveIndex(selectableIndices[nextPos]);
        return;
      }

      if (e.key === "ArrowUp" && selectableIndices.length > 0) {
        e.preventDefault();
        const currentPos = selectableIndices.indexOf(activeIndex);
        const prevPos =
          currentPos <= 0 ? selectableIndices.length - 1 : currentPos - 1;
        setActiveIndex(selectableIndices[prevPos]);
        return;
      }

      if (e.key !== "Enter") return;

      const highlighted = activeIndex >= 0 ? results[activeIndex] : undefined;
      const target =
        highlighted?.to && !highlighted.isGroupHeader
          ? highlighted
          : results.find((r) => r.to && !r.isGroupHeader);
      if (target?.to) {
        e.preventDefault();
        recordSelection(target);
        navigate({to: target.to});
        return;
      }

      // If user hit Enter during debounce or while loading, resolve immediately
      const trimmed = query.trim();
      if (trimmed && status === "loading") {
        e.preventDefault();
        navigateOnResolveRef.current = true;
        if (abortRef.current) abortRef.current.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        runSearch(trimmed, controller.signal);
      }
    },
    [
      activeIndex,
      handleClear,
      navigate,
      query,
      recordSelection,
      results,
      runSearch,
      selectableIndices,
      status,
    ],
  );

  return (
    <Box>
      {/* Search input */}
      <TextField
        inputRef={inputRef}
        autoFocus={!!initialQuery}
        fullWidth
        value={query}
        onFocus={() => setSearchActivated(true)}
        onChange={(e) => {
          setSearchActivated(true);
          setQuery(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        placeholder={t("search.placeholder")}
        helperText={<SearchHelperText />}
        aria-label={t("search.ariaLabel")}
        slotProps={{
          formHelperText: {component: "div"},
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon color={SEARCH_ICON_COLOR} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                {status === "loading" && <CircularProgress size={20} />}
                {query.length === 0 && status !== "loading" && (
                  <Box
                    component="kbd"
                    aria-hidden="true"
                    sx={{
                      display: {xs: "none", sm: "inline-flex"},
                      alignItems: "center",
                      justifyContent: "center",
                      minWidth: 24,
                      height: 24,
                      px: 0.75,
                      fontFamily: fontFamilyMono,
                      fontSize: "0.75rem",
                      color: "text.secondary",
                      border: 1,
                      borderColor: "divider",
                      borderRadius: `${radii.xs}px`,
                      userSelect: "none",
                    }}
                  >
                    /
                  </Box>
                )}
                {query.length > 0 && (
                  <IconButton
                    size="small"
                    onClick={handleClear}
                    aria-label={t("filter.clear", {
                      name: t("search.ariaLabel"),
                    })}
                    edge="end"
                    sx={{ml: status === "loading" ? 0.5 : 0}}
                  >
                    <ClearIcon fontSize="small" />
                  </IconButton>
                )}
              </InputAdornment>
            ),
            sx: {fontSize: SEARCH_INPUT_FONT_SIZE},
          },
        }}
        sx={{
          "& .MuiOutlinedInput-root": {
            borderRadius: `${radii.md}px`,
            backgroundColor: "background.paper",
          },
        }}
      />
      {/* Recent searches (shown when idle with saved history for this network) */}
      {!query.trim() && recentSearches.length > 0 && (
        <Stack
          direction="row"
          useFlexGap
          sx={{
            mt: 1.5,
            flexWrap: "wrap",
            gap: 1,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {recentSearches.map((item) => (
            <Chip
              key={item.to}
              icon={<HistoryIcon fontSize="small" />}
              label={item.label}
              size="small"
              variant="outlined"
              clickable
              onClick={() => navigate({to: item.to})}
              onDelete={() =>
                setRecentSearches(removeRecentSearch(networkName, item.to))
              }
              sx={{
                maxWidth: 260,
                borderRadius: `${radii.sm}px`,
                "& .MuiChip-label": {
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                },
              }}
            />
          ))}
        </Stack>
      )}
      {/* Inline results */}
      {(hasResults || isEmpty) && (
        <Surface
          padding="none"
          sx={{mt: 1, overflow: "hidden"}}
          aria-label={t("common.searchResultsAria")}
          aria-live="polite"
        >
          {isEmpty ? (
            <Box sx={{px: 2, py: 2.5, textAlign: "center"}}>
              <Typography
                sx={{
                  color: "text.secondary",
                }}
              >
                {t("search.emptyTitle", {query})}
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  mt: 0.5,
                }}
              >
                {t("search.emptyHint")}
              </Typography>
            </Box>
          ) : (
            results.map((result, idx) => (
              <Box
                key={result.to ?? `header-${result.label}`}
                sx={{
                  bgcolor: idx === activeIndex ? "action.hover" : "transparent",
                }}
              >
                {result.isGroupHeader ? (
                  <SearchResultGroupHeader
                    label={result.label}
                    labelKey={result.labelKey}
                  />
                ) : (
                  <SearchResultRow
                    result={result}
                    showChevron
                    onSelect={recordSelection}
                  />
                )}
                {idx < results.length - 1 && !result.isGroupHeader && (
                  <Divider />
                )}
              </Box>
            ))
          )}
        </Surface>
      )}
    </Box>
  );
}
