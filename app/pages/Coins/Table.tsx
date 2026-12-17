import {Network} from "@aptos-labs/ts-sdk";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  InputAdornment,
  Paper,
  Skeleton,
  Stack,
  Switch,
  Table,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import * as React from "react";
import {useCallback, useMemo, useRef, useState} from "react";
import type {CoinDescription} from "../../api/hooks/useGetCoinList";
import {
  type CoinMarketData,
  useGetCoinMarketData,
} from "../../api/hooks/useGetCoinMarketData";
import {useGetInMainnet} from "../../api/hooks/useGetInMainnet";
import HashButton, {HashType} from "../../components/HashButton";
import GeneralTableBody from "../../components/Table/GeneralTableBody";
import GeneralTableCell from "../../components/Table/GeneralTableCell";
import GeneralTableHeaderCell from "../../components/Table/GeneralTableHeaderCell";
import GeneralTableRow from "../../components/Table/GeneralTableRow";
import {
  getVerifiedMessageAndIcon,
  VerifiedCoinCell,
  VerifiedType,
  verifiedLevel,
} from "../../components/Table/VerifiedCell";
import VirtualizedTableBody from "../../components/Table/VirtualizedTableBody";
import {DataTableShell, EmptyState} from "../../components/ui";
import {useNetworkName} from "../../global-config/GlobalConfig";
import {useTranslation} from "../../i18n";
import {useAugmentToWithGlobalSearchParams, useNavigate} from "../../routing";
import {getAssetSymbol} from "../../utils";
import {getLearnMoreTooltip} from "../Transaction/helpers";

enum CoinVerificationFilterType {
  VERIFIED,
  RECOGNIZED,
  ALL,
}

// Default index for coins without a Panora order index.
// This large value ensures unindexed coins appear after indexed ones when sorting.
const DEFAULT_PANORA_INDEX = 1000000;

// Column counts for the table (used for empty state colSpan)
const BASE_COLUMN_COUNT = 4; // Asset, Name, Type, Status
const MAINNET_EXTRA_COLUMNS = 2; // Price, Market Cap

// Helper to get initial filter based on network
function getInitialFilter(networkName: string): CoinVerificationFilterType {
  return networkName === Network.MAINNET
    ? CoinVerificationFilterType.VERIFIED
    : CoinVerificationFilterType.ALL;
}

function formatPrice(
  price: number | string | null | undefined,
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string,
): string {
  if (price === null || price === undefined) {
    return "—";
  }
  const numPrice = typeof price === "string" ? parseFloat(price) : price;
  if (Number.isNaN(numPrice)) {
    return "—";
  }
  if (numPrice < 0.0001) {
    return `$${formatNumber(numPrice, {
      notation: "scientific",
      maximumFractionDigits: 2,
    })}`;
  }
  if (numPrice < 1) {
    return `$${formatNumber(numPrice, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    })}`;
  }
  return `$${formatNumber(numPrice, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatMarketCap(
  marketCap: number | null | undefined,
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string,
  formatCompactNumber: (value: number, fractionDigits?: number) => string,
): string {
  if (marketCap === null || marketCap === undefined || marketCap === 0) {
    return "—";
  }
  if (marketCap >= 1e3) {
    return `$${formatCompactNumber(marketCap, 2)}`;
  }
  return `$${formatNumber(marketCap, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

// Extended coin type with market data
type CoinWithMarketData = CoinDescription & {
  marketCap?: number | null;
  marketPrice?: number | null;
};

// Shared search input for the coins list (rendered in both the mobile card
// view and the desktop table view).
function CoinSearchField({
  value,
  onChange,
  width,
}: {
  value: string;
  onChange: (value: string) => void;
  width?: number;
}) {
  const {t} = useTranslation();
  return (
    <TextField
      size="small"
      placeholder={t("pages.coins.searchPlaceholder")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon sx={{color: "text.secondary"}} />
            </InputAdornment>
          ),
        },
      }}
      sx={{
        ...(width !== undefined && {width}),
        "& .MuiOutlinedInput-root": {
          borderRadius: 2,
        },
      }}
    />
  );
}

// Mobile card component for coins
function CoinCard({
  coin,
  networkName,
}: {
  coin: CoinWithMarketData;
  networkName: string;
}) {
  const {t, formatNumber, formatCompactNumber} = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const augmentTo = useAugmentToWithGlobalSearchParams();
  const inMainnet = useGetInMainnet();

  const assetId = coin.tokenAddress ?? coin.faAddress;
  const isFA = coin.faAddress && !coin.tokenAddress;
  const linkTo = isFA ? `/fungible_asset/${assetId}` : `/coin/${assetId}`;

  const symbol = getAssetSymbol(coin.panoraSymbol, coin.bridge, coin.symbol);

  const verification = verifiedLevel(
    {
      id: assetId ?? "Unknown",
      known: coin.chainId !== 0,
      isBanned: coin.isBanned,
      isInPanoraTokenList: coin.isInPanoraTokenList,
      symbol: coin?.panoraSymbol ?? coin.symbol,
    },
    networkName,
  );

  const handleClick = () => {
    if (assetId) {
      navigate({to: augmentTo(linkTo)});
    }
  };

  // Use market price from CoinGecko if available, otherwise use Panora price
  const displayPrice = coin.marketPrice ?? coin.usdPrice;

  return (
    <Paper
      onClick={handleClick}
      sx={{
        px: 2,
        py: 1.5,
        mb: 1,
        cursor: "pointer",
        backgroundColor: theme.palette.background.paper,
        borderRadius: 2,
        "&:hover": {
          filter:
            theme.palette.mode === "dark"
              ? "brightness(0.9)"
              : "brightness(0.99)",
        },
        "&:active": {
          background: theme.palette.neutralShade.main,
          transform: "translate(0,0.1rem)",
        },
      }}
    >
      {/* Row 1: Logo, Name, Symbol, Verified badge */}
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          mb: 0.75,
        }}
      >
        <Stack
          direction="row"
          spacing={1.5}
          sx={{
            alignItems: "center",
            flex: 1,
            minWidth: 0,
          }}
        >
          {coin.logoUrl && (
            <Box
              component="img"
              src={coin.logoUrl}
              alt={coin.symbol}
              sx={{width: 28, height: 28, borderRadius: "50%", flexShrink: 0}}
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          )}
          <Box sx={{minWidth: 0, flex: 1}}>
            <Typography
              sx={{
                fontWeight: 600,
                fontSize: "0.9rem",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {coin.name}
            </Typography>
            <Typography
              variant="caption"
              sx={{color: "text.secondary", fontSize: "0.75rem"}}
            >
              {symbol}
            </Typography>
          </Box>
        </Stack>
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              backgroundColor: theme.palette.action.hover,
              px: 0.75,
              py: 0.25,
              borderRadius: 1,
              fontSize: "0.7rem",
            }}
          >
            {isFA ? t("accountUi.fa") : t("accountUi.coin")}
          </Typography>
          {getVerifiedMessageAndIcon(verification.level).icon}
        </Stack>
      </Stack>
      {/* Row 2: Price and Market Cap */}
      {inMainnet && (
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Box>
            <Typography
              variant="caption"
              sx={{color: "text.secondary", fontSize: "0.7rem"}}
            >
              Price
            </Typography>
            <Typography sx={{fontSize: "0.85rem", fontWeight: 500}}>
              {formatPrice(displayPrice, formatNumber)}
            </Typography>
          </Box>
          <Box sx={{textAlign: "right"}}>
            <Typography
              variant="caption"
              sx={{color: "text.secondary", fontSize: "0.7rem"}}
            >
              Market Cap
            </Typography>
            <Typography sx={{fontSize: "0.85rem", fontWeight: 500}}>
              {formatMarketCap(
                coin.marketCap,
                formatNumber,
                formatCompactNumber,
              )}
            </Typography>
          </Box>
        </Stack>
      )}
    </Paper>
  );
}

// Table cell components
const CoinLogoCell = React.memo(function CoinLogoCell({
  coin,
}: {
  coin: CoinDescription;
}) {
  const assetId = coin.tokenAddress ?? coin.faAddress;
  const isFA = coin.faAddress && !coin.tokenAddress;

  function getType() {
    if (isFA) {
      return HashType.FUNGIBLE_ASSET;
    }
    return HashType.COIN;
  }

  return (
    <GeneralTableCell sx={{width: 400}}>
      <HashButton
        hash={assetId ?? "Unknown"}
        type={getType()}
        size="large"
        img={coin.logoUrl ? coin.logoUrl : coin.symbol}
      />
    </GeneralTableCell>
  );
});

const CoinNameCell = React.memo(function CoinNameCell({
  name,
  symbol,
}: {
  name: string;
  symbol: string;
}) {
  const theme = useTheme();
  return (
    <GeneralTableCell
      sx={{
        textAlign: "left",
        maxWidth: 200,
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      <Stack>
        <Typography
          sx={{
            fontWeight: 500,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {name}
        </Typography>
        <Typography
          variant="caption"
          sx={{color: theme.palette.text.secondary}}
        >
          {symbol}
        </Typography>
      </Stack>
    </GeneralTableCell>
  );
});

const CoinTypeCell = React.memo(function CoinTypeCell({
  coin,
}: {
  coin: CoinDescription;
}) {
  const {t} = useTranslation();
  const theme = useTheme();
  const isFA = coin.faAddress && !coin.tokenAddress;

  return (
    <GeneralTableCell>
      <Typography
        variant="caption"
        sx={{
          backgroundColor: theme.palette.action.hover,
          px: 1,
          py: 0.5,
          borderRadius: 1,
          fontSize: "0.75rem",
        }}
      >
        {isFA ? t("accountUi.fungibleAsset") : t("accountUi.coin")}
      </Typography>
    </GeneralTableCell>
  );
});

const CoinVerifiedCell = React.memo(function CoinVerifiedCell({
  coin,
}: {
  coin: CoinDescription;
}) {
  return VerifiedCoinCell({
    data: {
      id: coin.tokenAddress ?? coin.faAddress ?? "Unknown",
      known: coin.chainId !== 0,
      isBanned: coin.isBanned,
      isInPanoraTokenList: coin.isInPanoraTokenList,
      symbol: coin?.panoraSymbol ?? coin.symbol,
    },
  });
});

const PriceCell = React.memo(function PriceCell({
  price,
}: {
  price: number | string | null;
}) {
  const inMainnet = useGetInMainnet();
  const {formatNumber} = useTranslation();

  if (!inMainnet) {
    return <GeneralTableCell sx={{textAlign: "right"}}>—</GeneralTableCell>;
  }

  return (
    <GeneralTableCell sx={{textAlign: "right"}}>
      {formatPrice(price, formatNumber)}
    </GeneralTableCell>
  );
});

const MarketCapCell = React.memo(function MarketCapCell({
  marketCap,
}: {
  marketCap: number | null | undefined;
}) {
  const inMainnet = useGetInMainnet();
  const {formatNumber, formatCompactNumber} = useTranslation();

  if (!inMainnet) {
    return <GeneralTableCell sx={{textAlign: "right"}}>—</GeneralTableCell>;
  }

  return (
    <GeneralTableCell sx={{textAlign: "right"}}>
      {formatMarketCap(marketCap, formatNumber, formatCompactNumber)}
    </GeneralTableCell>
  );
});

type CoinsListTableProps = {
  coins: CoinDescription[];
  isLoading: boolean;
};

export default function CoinsListTable({
  coins,
  isLoading,
}: CoinsListTableProps) {
  const {t, formatInteger} = useTranslation();
  const theme = useTheme();
  const networkName = useNetworkName();
  const inMainnet = useGetInMainnet();

  // Initialize filter directly based on network to avoid flash of incorrect content
  const [verificationFilter, setVerificationFilter] = useState(() =>
    getInitialFilter(networkName),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [showEmojicoins, setShowEmojicoins] = useState(false);
  const coinsTableScrollRef = useRef<HTMLDivElement>(null);

  // Fetch market data from CoinGecko
  const {
    data: marketData,
    isLoading: isMarketDataLoading,
    errors: marketDataErrors,
  } = useGetCoinMarketData(coins);

  const getCoinId = useCallback((coin: CoinDescription): string | null => {
    return coin.tokenAddress ?? coin.faAddress;
  }, []);

  // Memoize coin verifications calculation
  const coinVerifications = useMemo<Record<string, VerifiedType>>(() => {
    const verifications: Record<string, VerifiedType> = {};
    coins.forEach((coin) => {
      const coinId = getCoinId(coin);
      if (coinId) {
        verifications[coinId] = verifiedLevel(
          {
            id: coin.tokenAddress ?? coin.faAddress ?? "Unknown",
            known: coin.chainId !== 0,
            isBanned: coin.isBanned,
            isInPanoraTokenList: coin.isInPanoraTokenList,
            symbol: coin?.panoraSymbol ?? coin.symbol,
          },
          networkName,
        ).level;
      }
    });
    return verifications;
  }, [coins, getCoinId, networkName]);

  // Merge coins with market data
  const coinsWithMarketData = useMemo<CoinWithMarketData[]>(() => {
    return coins.map((coin) => {
      const geckoData: CoinMarketData | undefined = coin.coinGeckoId
        ? marketData?.[coin.coinGeckoId]
        : undefined;

      return {
        ...coin,
        marketCap: geckoData?.market_cap ?? null,
        marketPrice: geckoData?.current_price ?? null,
      };
    });
  }, [coins, marketData]);

  // Filter and search logic
  const filteredCoins = useMemo(() => {
    let filtered = coinsWithMarketData;

    // Hide emojicoins unless the user opts in
    if (!showEmojicoins) {
      filtered = filtered.filter(
        (coin) => !coin.panoraTags.includes("Emojicoin"),
      );
    }

    // Apply verification filter
    switch (verificationFilter) {
      case CoinVerificationFilterType.VERIFIED:
        filtered = filtered.filter((coin) => {
          const coinId = getCoinId(coin);
          if (coinId && coinVerifications[coinId]) {
            const level = coinVerifications[coinId];
            return (
              level === VerifiedType.LABS_VERIFIED ||
              level === VerifiedType.COMMUNITY_VERIFIED ||
              level === VerifiedType.NATIVE_TOKEN
            );
          }
          return false;
        });
        break;
      case CoinVerificationFilterType.RECOGNIZED:
        filtered = filtered.filter((coin) => {
          const coinId = getCoinId(coin);
          if (coinId && coinVerifications[coinId]) {
            const level = coinVerifications[coinId];
            return (
              level === VerifiedType.LABS_VERIFIED ||
              level === VerifiedType.COMMUNITY_VERIFIED ||
              level === VerifiedType.NATIVE_TOKEN ||
              level === VerifiedType.RECOGNIZED
            );
          }
          return false;
        });
        break;
      default:
        break;
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      filtered = filtered.filter((coin) => {
        const name = coin.name?.toLowerCase() || "";
        const symbol = coin.symbol?.toLowerCase() || "";
        const panoraSymbol = coin.panoraSymbol?.toLowerCase() || "";
        const tokenAddress = coin.tokenAddress?.toLowerCase() || "";
        const faAddress = coin.faAddress?.toLowerCase() || "";

        return (
          name.includes(query) ||
          symbol.includes(query) ||
          panoraSymbol.includes(query) ||
          tokenAddress.includes(query) ||
          faAddress.includes(query)
        );
      });
    }

    // Sort by market cap (descending), coins without market cap go to the end
    // Use spread operator to avoid mutating the original array
    return [...filtered].sort((a, b) => {
      const aMarketCap = a.marketCap ?? 0;
      const bMarketCap = b.marketCap ?? 0;

      // If both have market cap, sort descending
      if (aMarketCap > 0 && bMarketCap > 0) {
        return bMarketCap - aMarketCap;
      }
      // Coins with market cap come first
      if (aMarketCap > 0) return -1;
      if (bMarketCap > 0) return 1;

      // For coins without market cap, use panora index
      const aIndex =
        a.panoraOrderIndex ?? a.panoraIndex ?? DEFAULT_PANORA_INDEX;
      const bIndex =
        b.panoraOrderIndex ?? b.panoraIndex ?? DEFAULT_PANORA_INDEX;
      return aIndex - bIndex;
    });
  }, [
    coinsWithMarketData,
    verificationFilter,
    searchQuery,
    coinVerifications,
    getCoinId,
    showEmojicoins,
  ]);

  const selectedTextColor = theme.palette.primary.main;
  const unselectedTextColor = theme.palette.text.secondary;
  const dividerTextColor =
    theme.palette.mode === "dark"
      ? theme.palette.neutralShade.lighter
      : theme.palette.neutralShade.darker;

  const filterSelector = (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        justifyContent: "flex-end",
        alignItems: "center",
        marginY: 0.5,
        flexWrap: "wrap",
      }}
    >
      <Button
        variant="text"
        aria-pressed={
          CoinVerificationFilterType.VERIFIED === verificationFilter
        }
        onClick={() =>
          setVerificationFilter(CoinVerificationFilterType.VERIFIED)
        }
        sx={{
          fontSize: 12,
          fontWeight: 600,
          minWidth: "auto",
          color:
            CoinVerificationFilterType.VERIFIED === verificationFilter
              ? selectedTextColor
              : unselectedTextColor,
          padding: 0,
          "&:hover": {
            background: "transparent",
          },
        }}
      >
        {t("verified.level.labs")}
      </Button>
      <Typography
        variant="subtitle1"
        sx={{
          fontSize: 11,
          fontWeight: 600,
          color: dividerTextColor,
        }}
      >
        |
      </Typography>
      <Button
        variant="text"
        aria-pressed={
          CoinVerificationFilterType.RECOGNIZED === verificationFilter
        }
        onClick={() =>
          setVerificationFilter(CoinVerificationFilterType.RECOGNIZED)
        }
        sx={{
          fontSize: 12,
          fontWeight: 600,
          minWidth: "auto",
          color:
            CoinVerificationFilterType.RECOGNIZED === verificationFilter
              ? selectedTextColor
              : unselectedTextColor,
          padding: 0,
          "&:hover": {
            background: "transparent",
          },
        }}
      >
        {t("verified.level.recognized")}
      </Button>
      <Typography
        variant="subtitle1"
        sx={{
          fontSize: 11,
          fontWeight: 600,
          color: dividerTextColor,
        }}
      >
        |
      </Typography>
      <Button
        variant="text"
        aria-pressed={CoinVerificationFilterType.ALL === verificationFilter}
        onClick={() => setVerificationFilter(CoinVerificationFilterType.ALL)}
        sx={{
          fontSize: 12,
          fontWeight: 600,
          minWidth: "auto",
          color:
            CoinVerificationFilterType.ALL === verificationFilter
              ? selectedTextColor
              : unselectedTextColor,
          padding: 0,
          "&:hover": {
            background: "transparent",
          },
        }}
      >
        {t("common.all")}
      </Button>
    </Stack>
  );

  const emojicoinToggle = (
    <FormControlLabel
      control={
        <Switch
          size="small"
          checked={showEmojicoins}
          onChange={(e) => setShowEmojicoins(e.target.checked)}
        />
      }
      label={t("accountUi.showEmojicoins")}
      slotProps={{
        typography: {
          sx: {fontSize: 12, fontWeight: 600, color: unselectedTextColor},
        },
      }}
      sx={{mr: 0}}
    />
  );

  // Render one row on demand so toggling filters does not allocate thousands of elements at once.
  const renderCoinRow = useCallback(
    (index: number) => {
      const coin = filteredCoins[index];
      if (!coin) {
        return <GeneralTableRow key={`coin-row-missing-${index}`} />;
      }
      const rowKey = coin.tokenAddress ?? coin.faAddress ?? `coin-row-${index}`;
      const symbol = getAssetSymbol(
        coin.panoraSymbol,
        coin.bridge,
        coin.symbol,
      );
      const displayPrice = coin.marketPrice ?? coin.usdPrice;
      return (
        <GeneralTableRow key={rowKey}>
          <CoinLogoCell coin={coin} />
          <CoinNameCell name={coin.name} symbol={symbol} />
          <CoinTypeCell coin={coin} />
          <CoinVerifiedCell coin={coin} />
          <PriceCell price={displayPrice} />
          <MarketCapCell marketCap={coin.marketCap} />
        </GeneralTableRow>
      );
    },
    [filteredCoins],
  );

  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  // Loading skeleton
  if (isLoading) {
    return (
      <Box>
        {[...Array(10)].map((_, i) => (
          <Skeleton // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton list
            key={`skeleton-${i}`}
            variant="rectangular"
            height={60}
            sx={{mb: 1, borderRadius: 1}}
          />
        ))}
      </Box>
    );
  }

  // Market data error alert (only show if we had errors and no data)
  const showMarketDataError =
    marketDataErrors.length > 0 && !marketData && inMainnet;

  // Mobile card view
  if (isMobile) {
    return (
      <>
        <Stack direction="column" spacing={2} sx={{mb: 2}}>
          <CoinSearchField value={searchQuery} onChange={setSearchQuery} />
          <Stack
            direction="row"
            useFlexGap
            sx={{
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              columnGap: 1,
              rowGap: 0.5,
            }}
          >
            {emojicoinToggle}
            {filterSelector}
          </Stack>
        </Stack>
        {showMarketDataError && (
          <Alert severity="warning" sx={{mb: 2}}>
            Unable to load market data. Price and market cap may be unavailable.
          </Alert>
        )}
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 2,
          }}
        >
          {t("accountUi.coinsFound", {
            count: formatInteger(filteredCoins.length),
          })}
          {isMarketDataLoading && t("accountUi.loadingMarketData")}
        </Typography>
        <Box>
          {filteredCoins.length > 0 ? (
            filteredCoins.map((coin, i) => (
              <CoinCard
                key={coin.tokenAddress ?? coin.faAddress ?? i}
                coin={coin}
                networkName={networkName}
              />
            ))
          ) : (
            <EmptyState title={t("accountUi.noCoinsFound")} />
          )}
        </Box>
      </>
    );
  }

  // Desktop table view
  return (
    <>
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          mb: 2,
        }}
      >
        <CoinSearchField
          value={searchQuery}
          onChange={setSearchQuery}
          width={350}
        />
        <Stack
          direction="row"
          spacing={2}
          sx={{
            alignItems: "center",
          }}
        >
          {emojicoinToggle}
          {filterSelector}
        </Stack>
      </Stack>
      {showMarketDataError && (
        <Alert severity="warning" sx={{mb: 2}}>
          Unable to load market data. Price and market cap may be unavailable.
        </Alert>
      )}
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 2,
        }}
      >
        {t("accountUi.coinsFound", {
          count: formatInteger(filteredCoins.length),
        })}
        {isMarketDataLoading && t("accountUi.loadingMarketData")}
      </Typography>
      <DataTableShell>
        <Box
          ref={coinsTableScrollRef}
          sx={{
            overflowX: "auto",
            overflowY: "auto",
            maxHeight: "min(70vh, 720px)",
          }}
        >
          <Table aria-label={t("common.coinsAria")} data-entity-type="coin">
            <TableHead>
              <TableRow>
                <GeneralTableHeaderCell headerKey="table.asset" />
                <GeneralTableHeaderCell headerKey="table.name" />
                <GeneralTableHeaderCell headerKey="table.type" />
                <GeneralTableHeaderCell
                  headerKey="table.status"
                  tooltip={getLearnMoreTooltip("coin_verification")}
                  isTableTooltip={true}
                />
                {inMainnet && (
                  <>
                    <GeneralTableHeaderCell
                      headerKey="table.price"
                      textAlignRight
                    />
                    <GeneralTableHeaderCell
                      headerKey="table.marketCap"
                      textAlignRight
                    />
                  </>
                )}
              </TableRow>
            </TableHead>
            {filteredCoins.length > 0 ? (
              <VirtualizedTableBody
                estimatedRowHeight={60}
                virtualizationThreshold={15}
                scrollElementRef={coinsTableScrollRef}
                rowCount={filteredCoins.length}
                renderRow={renderCoinRow}
              />
            ) : (
              <GeneralTableBody>
                <TableRow>
                  <GeneralTableCell
                    colSpan={
                      BASE_COLUMN_COUNT +
                      (inMainnet ? MAINNET_EXTRA_COLUMNS : 0)
                    }
                    sx={{textAlign: "center", py: 3}}
                  >
                    <Typography
                      variant="body1"
                      sx={{
                        color: "text.secondary",
                      }}
                    >
                      {t("accountUi.noCoinsFound")}
                    </Typography>
                  </GeneralTableCell>
                </TableRow>
              </GeneralTableBody>
            )}
          </Table>
        </Box>
      </DataTableShell>
    </>
  );
}
