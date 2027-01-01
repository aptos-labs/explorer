import {Network} from "@aptos-labs/ts-sdk";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import {
  Box,
  Button,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Switch,
  Table,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import * as React from "react";
import {useCallback, useMemo} from "react";
import type {ConfidentialStoreQueryState} from "../../../api/hooks/useAccountHasConfidentialStores";
import type {CoinDescription} from "../../../api/hooks/useGetCoinList";
import {useGetInMainnet} from "../../../api/hooks/useGetInMainnet";
import HashButton, {HashType} from "../../../components/HashButton";
import StyledTooltip, {
  StyledLearnMoreTooltip,
} from "../../../components/StyledTooltip";
import GeneralTableBody from "../../../components/Table/GeneralTableBody";
import GeneralTableCell from "../../../components/Table/GeneralTableCell";
import GeneralTableHeaderCell from "../../../components/Table/GeneralTableHeaderCell";
import GeneralTableRow from "../../../components/Table/GeneralTableRow";
import {
  getVerifiedMessageAndIcon,
  VerifiedCoinCell,
  VerifiedType,
  verifiedLevel,
} from "../../../components/Table/VerifiedCell";
import VirtualizedTableBody from "../../../components/Table/VirtualizedTableBody";
import {useNetworkName} from "../../../global-config/GlobalConfig";
import {useTranslation} from "../../../i18n";
import {
  useAugmentToWithGlobalSearchParams,
  useNavigate,
} from "../../../routing";
import {monoKicker, tabularNums} from "../../../themes/tokens";
import {getAssetSymbol} from "../../../utils";
import {getLearnMoreTooltip} from "../../Transaction/helpers";
import {
  getPortfolioAssetKey,
  type PortfolioUsdSummary,
} from "../utils/portfolioUsd";

const CoinNameCell = React.memo(function CoinNameCell({name}: {name: string}) {
  return (
    <GeneralTableCell
      sx={{
        textAlign: "left",
        maxWidth: 300,
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {name}
    </GeneralTableCell>
  );
});

const AmountCell = React.memo(function AmountCell({
  amount,
  decimals,
  symbol,
}: {
  amount: number | null | undefined;
  decimals: number | null | undefined;
  symbol: string;
}) {
  const theme = useTheme();
  const {formatNumber} = useTranslation();
  if (amount == null || decimals == null) {
    return <GeneralTableCell>-</GeneralTableCell>;
  }

  const formattedAmount = amount / 10 ** decimals;
  return (
    <GeneralTableCell>
      <span>{formatNumber(formattedAmount)}</span>
      <span style={{marginLeft: 8, color: theme.palette.text.secondary}}>
        {symbol}
      </span>
    </GeneralTableCell>
  );
});

function formatPortfolioShare(
  sharePercent: number | undefined,
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string,
): string | null {
  if (sharePercent === undefined || !Number.isFinite(sharePercent)) {
    return null;
  }
  if (sharePercent <= 0) {
    return null;
  }
  if (sharePercent < 0.1) {
    return "<0.1%";
  }
  return `${formatNumber(sharePercent, {maximumFractionDigits: 1})}%`;
}

const USDCell = React.memo(function USDCell({
  amount,
  sharePercent,
}: {
  amount: number | null | undefined;
  sharePercent?: number | undefined;
}) {
  const theme = useTheme();
  const {t, formatNumber} = useTranslation();
  const inMainnet = useGetInMainnet();
  if (amount === null || amount === undefined || !inMainnet) {
    return <GeneralTableCell>{t("common.na")}</GeneralTableCell>;
  }

  const shareLabel = formatPortfolioShare(sharePercent, formatNumber);

  return (
    <GeneralTableCell>
      <Stack
        direction="row"
        spacing={1}
        sx={{alignItems: "baseline", ...tabularNums}}
      >
        <span>
          $
          {formatNumber(amount, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
          <span style={{marginLeft: 6, color: theme.palette.text.secondary}}>
            {t("common.usd")}
          </span>
        </span>
        {shareLabel && (
          <Typography
            component="span"
            sx={{
              fontSize: "0.75rem",
              color: "text.secondary",
              ...tabularNums,
            }}
          >
            ({shareLabel})
          </Typography>
        )}
      </Stack>
    </GeneralTableCell>
  );
});

const ConfidentialIndicatorCell = React.memo(
  function ConfidentialIndicatorCell({
    confidential,
  }: {
    confidential: ConfidentialStoreQueryState;
  }) {
    const {t} = useTranslation();
    const theme = useTheme();
    if (confidential.pending) {
      return (
        <GeneralTableCell sx={{textAlign: "center", width: 56}}>
          …
        </GeneralTableCell>
      );
    }
    if (confidential.hasStore !== true) {
      return <GeneralTableCell sx={{textAlign: "center", width: 56}} />;
    }
    return (
      <GeneralTableCell sx={{textAlign: "center", width: 56}}>
        <StyledTooltip title={t("accountUi.confidentialBalanceTip")}>
          <VisibilityOffOutlined
            fontSize="small"
            htmlColor={theme.palette.text.secondary}
            aria-label={t("common.hasConfidentialBalance")}
          />
        </StyledTooltip>
      </GeneralTableCell>
    );
  },
);

const CoinTypeCell = React.memo(function CoinTypeCell({
  data,
}: {
  data: CoinDescriptionPlusAmount;
}) {
  function getType() {
    switch (data.tokenStandard) {
      case "v1":
        return HashType.COIN;
      case "v2":
        return HashType.FUNGIBLE_ASSET;
      default:
        return HashType.OTHERS;
    }
  }

  return (
    <GeneralTableCell sx={{width: 450}}>
      <HashButton
        hash={data.tokenAddress ?? data.faAddress ?? "Unknown"}
        type={getType()}
        size="large"
        img={data.logoUrl ? data.logoUrl : data.symbol}
      />
    </GeneralTableCell>
  );
});

const CoinVerifiedCell = React.memo(function CoinVerifiedCell({
  data,
}: {
  data: CoinDescriptionPlusAmount;
}) {
  return VerifiedCoinCell({
    data: {
      id: data.tokenAddress ?? data.faAddress ?? "Unknown",
      known: data.chainId !== 0,
      isBanned: data.isBanned,
      isInPanoraTokenList: data.isInPanoraTokenList,
      symbol: data?.panoraSymbol ?? data.symbol,
    },
  });
});

export enum CoinVerificationFilterType {
  VERIFIED,
  RECOGNIZED,
  ALL,
  NONE, // Turns it off entirely
}

export function matchesCoinVerificationFilter(
  level: VerifiedType,
  filter: CoinVerificationFilterType,
): boolean {
  switch (filter) {
    case CoinVerificationFilterType.VERIFIED:
      return (
        level === VerifiedType.LABS_VERIFIED ||
        level === VerifiedType.COMMUNITY_VERIFIED ||
        level === VerifiedType.NATIVE_TOKEN
      );
    case CoinVerificationFilterType.RECOGNIZED:
      return (
        level === VerifiedType.LABS_VERIFIED ||
        level === VerifiedType.COMMUNITY_VERIFIED ||
        level === VerifiedType.NATIVE_TOKEN ||
        level === VerifiedType.RECOGNIZED
      );
    case CoinVerificationFilterType.ALL:
    case CoinVerificationFilterType.NONE:
      return true;
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}

export type CoinDescriptionPlusAmount = {
  amount: number;
  tokenStandard: string;
  usdValue: number | null;
  assetType: string;
  assetVersion: string;
  /** FA metadata object address for `0x1::confidential_asset::has_confidential_store` (v2: asset_type; v1: paired FA when known). */
  confidentialMetadataKey: string | null;
} & CoinDescription;

// Mobile card component for coins
function CoinCard({
  coin,
  networkName,
  getConfidentialStore,
  sharePercent,
}: {
  coin: CoinDescriptionPlusAmount;
  networkName: string;
  getConfidentialStore: (
    key: string | null | undefined,
  ) => ConfidentialStoreQueryState;
  sharePercent?: number | undefined;
}) {
  const {t, formatNumber} = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const augmentTo = useAugmentToWithGlobalSearchParams();
  const inMainnet = useGetInMainnet();

  const assetId = coin.tokenAddress ?? coin.faAddress;
  const isFA = coin.tokenStandard === "v2";
  const linkTo = isFA ? `/fungible_asset/${assetId}` : `/coin/${assetId}`;

  const confidential = getConfidentialStore(coin.confidentialMetadataKey);

  const formattedAmount =
    coin.amount != null && coin.decimals != null
      ? coin.amount / 10 ** coin.decimals
      : null;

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
      {/* Row 1: Logo, Name, Type, Verified badge */}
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
              sx={{width: 24, height: 24, borderRadius: "50%", flexShrink: 0}}
            />
          )}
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
            sx={{
              color: "text.secondary",
              flexShrink: 0,
              backgroundColor: theme.palette.action.hover,
              px: 0.75,
              py: 0.25,
              borderRadius: 1,
              fontSize: "0.7rem",
            }}
          >
            {isFA ? t("accountUi.fa") : t("accountUi.coin")}
          </Typography>
        </Stack>
        <Stack
          direction="row"
          spacing={0.5}
          sx={{
            alignItems: "center",
          }}
        >
          {confidential.hasStore === true && (
            <StyledTooltip title={t("accountUi.confidentialBalanceTip")}>
              <VisibilityOffOutlined
                fontSize="small"
                htmlColor={theme.palette.text.secondary}
                aria-label={t("common.hasConfidentialBalance")}
              />
            </StyledTooltip>
          )}
          {getVerifiedMessageAndIcon(verification.level).icon}
        </Stack>
      </Stack>
      {/* Row 2: Amount + Symbol, USD Value */}
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Typography sx={{fontSize: "0.85rem"}}>
          {formattedAmount !== null ? (
            <>
              {formatNumber(formattedAmount)}
              <Typography
                component="span"
                sx={{ml: 0.75, color: "text.secondary", fontSize: "0.85rem"}}
              >
                {symbol}
              </Typography>
            </>
          ) : (
            "-"
          )}
        </Typography>
        <Typography
          sx={{fontSize: "0.85rem", color: "text.secondary", ...tabularNums}}
        >
          {formattedAmount !== null && coin.usdValue !== null && inMainnet
            ? (() => {
                const usdStr = `$${formatNumber(coin.usdValue, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`;
                const shareLabel = formatPortfolioShare(
                  sharePercent,
                  formatNumber,
                );
                return shareLabel ? `${usdStr} (${shareLabel})` : usdStr;
              })()
            : ""}
        </Typography>
      </Stack>
    </Paper>
  );
}

export function CoinsTable({
  coins,
  getConfidentialStore,
  coinDataLoading = false,
  portfolioSummary,
  showZeroBalance: controlledShowZeroBalance,
  onShowZeroBalanceChange,
  verificationFilter: controlledVerificationFilter,
  onVerificationFilterChange,
}: {
  coins: CoinDescriptionPlusAmount[];
  getConfidentialStore: (
    key: string | null | undefined,
  ) => ConfidentialStoreQueryState;
  coinDataLoading?: boolean;
  portfolioSummary?: PortfolioUsdSummary;
  showZeroBalance?: boolean;
  onShowZeroBalanceChange?: (showZero: boolean) => void;
  verificationFilter?: CoinVerificationFilterType;
  onVerificationFilterChange?: (filter: CoinVerificationFilterType) => void;
}) {
  const {t, formatNumber, formatInteger} = useTranslation();
  const theme = useTheme();
  const networkName = useNetworkName();
  const inMainnet = useGetInMainnet();
  const [internalVerificationFilter, setInternalVerificationFilter] =
    React.useState(
      networkName === Network.MAINNET
        ? CoinVerificationFilterType.VERIFIED
        : CoinVerificationFilterType.NONE,
    );
  // 記錄是否顯示 0 餘額的狀態 (State to track if zero balance coins should be shown)
  const [internalShowZeroBalance, setInternalShowZeroBalance] =
    React.useState(false);

  const verificationFilter =
    controlledVerificationFilter ?? internalVerificationFilter;
  const setVerificationFilter =
    onVerificationFilterChange ?? setInternalVerificationFilter;
  const showZeroBalance = controlledShowZeroBalance ?? internalShowZeroBalance;
  const setShowZeroBalance =
    onShowZeroBalanceChange ?? setInternalShowZeroBalance;

  // Set default filter based on network (when uncontrolled)
  React.useEffect(() => {
    if (controlledVerificationFilter !== undefined) return;
    if (networkName === Network.MAINNET) {
      setInternalVerificationFilter(CoinVerificationFilterType.VERIFIED);
    } else {
      setInternalVerificationFilter(CoinVerificationFilterType.NONE);
    }
  }, [networkName, controlledVerificationFilter]);

  const toIndex = useCallback((coin: CoinDescriptionPlusAmount): number => {
    return coin.panoraOrderIndex
      ? coin.panoraOrderIndex
      : coin.chainId !== 0
        ? 0
        : 1000000;
  }, []);

  const getCoinId = useCallback(
    (coin: CoinDescriptionPlusAmount): string | null => {
      return coin.tokenAddress ?? coin.faAddress;
    },
    [],
  );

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

  // Memoize filter logic
  const filterCoins = useCallback(
    (
      coinsToFilter: CoinDescriptionPlusAmount[],
      filter: CoinVerificationFilterType,
      showZero: boolean,
    ): CoinDescriptionPlusAmount[] => {
      let filtered: CoinDescriptionPlusAmount[];

      let baseCoins = coinsToFilter;
      // 過濾餘額為 0 的 coin (Filter out coins with 0 balance based on toggle)
      if (!showZero) {
        baseCoins = baseCoins.filter((coin) => {
          // v1 coins derive their confidential key from Panora data; keep them
          // visible until that data finishes loading so we don't incorrectly
          // drop zero-balance confidential rows.
          if (coinDataLoading && coin.tokenStandard === "v1") {
            return true;
          }
          const c = getConfidentialStore(coin.confidentialMetadataKey);
          if (c.pending) {
            return true;
          }
          if (c.hasStore === true) {
            return true;
          }
          return coin.amount > 0;
        });
      }

      switch (filter) {
        case CoinVerificationFilterType.VERIFIED:
          filtered = baseCoins.filter((coin) => {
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
          filtered = baseCoins.filter((coin) => {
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
          filtered = baseCoins;
          break;
      }

      return filtered.sort((a, b) => toIndex(a) - toIndex(b));
    },
    [
      coinVerifications,
      getCoinId,
      getConfidentialStore,
      toIndex,
      coinDataLoading,
    ],
  );

  // Memoize filtered and sorted coins
  const filteredCoins = useMemo(
    () => filterCoins(coins, verificationFilter, showZeroBalance),
    [coins, verificationFilter, showZeroBalance, filterCoins],
  );

  const selectedTextColor = theme.palette.primary.main;
  const unselectedTextColor = theme.palette.text.secondary;
  const dividerTextColor =
    theme.palette.mode === "dark"
      ? theme.palette.neutralShade.lighter
      : theme.palette.neutralShade.darker;

  const filterSelector = (
    <Stack
      direction={{xs: "column", sm: "row"}}
      spacing={2}
      sx={{
        justifyContent: "space-between",
        alignItems: {xs: "flex-start", sm: "center"},
        marginY: 1.5,
      }}
    >
      {inMainnet && portfolioSummary && portfolioSummary.totalUsd !== null ? (
        <Stack
          direction="row"
          spacing={1}
          sx={{alignItems: "baseline", flexWrap: "wrap"}}
        >
          <Stack direction="row" spacing={0.5} sx={{alignItems: "center"}}>
            <Typography sx={{...monoKicker, color: "text.secondary"}}>
              {t("accountUi.totalPortfolio")}
            </Typography>
            <StyledTooltip title={t("accountUi.totalPortfolioTip")}>
              <IconButton
                size="small"
                aria-label={t("common.learnMore")}
                sx={{p: 0.25, color: "text.secondary"}}
              >
                <InfoOutlinedIcon sx={{fontSize: 14}} />
              </IconButton>
            </StyledTooltip>
          </Stack>
          <Typography
            sx={{
              ...tabularNums,
              fontSize: "0.95rem",
              fontWeight: 600,
            }}
          >
            $
            {formatNumber(portfolioSummary.totalUsd, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {t("common.usd")}
          </Typography>
          <Typography
            sx={{
              ...tabularNums,
              fontSize: "0.75rem",
              color: "text.secondary",
            }}
          >
            {portfolioSummary.pricedAssetCount === 1
              ? t("accountUi.portfolioAssetsOne", {
                  count: formatInteger(portfolioSummary.pricedAssetCount),
                })
              : t("accountUi.portfolioAssetsMany", {
                  count: formatInteger(portfolioSummary.pricedAssetCount),
                })}
          </Typography>
        </Stack>
      ) : (
        <Box />
      )}
      <Stack
        direction="row"
        spacing={2}
        sx={{
          justifyContent: "flex-end",
          alignItems: "center",
        }}
      >
        {verificationFilter !== CoinVerificationFilterType.NONE && (
          <Stack
            direction="row"
            spacing={1}
            sx={{
              alignItems: "center",
            }}
          >
            <Button
              variant="text"
              onClick={() =>
                setVerificationFilter(CoinVerificationFilterType.VERIFIED)
              }
              sx={{
                fontSize: 12,
                fontWeight: 600,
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
              onClick={() =>
                setVerificationFilter(CoinVerificationFilterType.RECOGNIZED)
              }
              sx={{
                fontSize: 12,
                fontWeight: 600,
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
              onClick={() =>
                setVerificationFilter(CoinVerificationFilterType.ALL)
              }
              sx={{
                fontSize: 12,
                fontWeight: 600,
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
        )}

        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={showZeroBalance}
              onChange={(e) => setShowZeroBalance(e.target.checked)}
            />
          }
          label={t("accountUi.showZeroBalance")}
          slotProps={{typography: {variant: "body2"}}}
          sx={{margin: 0}}
        />
      </Stack>
    </Stack>
  );

  // Memoize coin rows for virtualization
  const coinRows = useMemo(() => {
    return filteredCoins.map((coinDesc, i) => {
      let friendlyType = coinDesc.tokenStandard;
      switch (friendlyType) {
        case "v1":
          friendlyType = t("accountUi.coin");
          break;
        case "v2":
          friendlyType = t("accountUi.fungibleAsset");
          break;
      }
      return (
        <GeneralTableRow
          key={coinDesc.tokenAddress ?? coinDesc.faAddress ?? `coin-${i}`}
        >
          <CoinNameCell name={coinDesc.name} />
          <CoinNameCell name={friendlyType} />
          <CoinTypeCell data={coinDesc} />
          <CoinVerifiedCell data={coinDesc} />
          <ConfidentialIndicatorCell
            confidential={getConfidentialStore(
              coinDesc.confidentialMetadataKey,
            )}
          />
          <AmountCell
            amount={coinDesc.amount}
            decimals={coinDesc.decimals}
            symbol={getAssetSymbol(
              coinDesc.panoraSymbol,
              coinDesc.bridge,
              coinDesc.symbol,
            )}
          />
          <USDCell
            amount={coinDesc.usdValue}
            sharePercent={
              portfolioSummary?.shareByAssetKey[getPortfolioAssetKey(coinDesc)]
            }
          />
        </GeneralTableRow>
      );
    });
  }, [filteredCoins, getConfidentialStore, portfolioSummary, t]);

  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  // Mobile card view
  if (isMobile) {
    return (
      <>
        {filterSelector}
        <Box>
          {filteredCoins.length > 0 ? (
            filteredCoins.map((coin, i) => (
              <CoinCard
                key={coin.tokenAddress ?? coin.faAddress ?? `coin-${i}`}
                coin={coin}
                networkName={networkName}
                getConfidentialStore={getConfidentialStore}
                sharePercent={
                  portfolioSummary?.shareByAssetKey[getPortfolioAssetKey(coin)]
                }
              />
            ))
          ) : (
            <Typography
              variant="body1"
              sx={{
                color: "text.secondary",
                textAlign: "center",
                py: 3,
              }}
            >
              {t("accountUi.noCoinsFound")}
            </Typography>
          )}
        </Box>
      </>
    );
  }

  // Desktop table view
  return (
    <>
      {filterSelector}
      <Box sx={{overflowX: "auto"}}>
        <Table
          aria-label={t("common.accountCoinsAria")}
          data-entity-type="coin"
        >
          <TableHead>
            <TableRow>
              <GeneralTableHeaderCell headerKey="table.name" />
              <GeneralTableHeaderCell headerKey="table.assetType" />
              <GeneralTableHeaderCell headerKey="table.asset" />
              <GeneralTableHeaderCell
                headerKey="table.verified"
                tooltip={getLearnMoreTooltip("coin_verification")}
                isTableTooltip={true}
              />
              <GeneralTableHeaderCell
                headerKey="table.confidential"
                tooltip={
                  <StyledLearnMoreTooltip
                    text={t("accountUi.confidentialBalanceTip")}
                  />
                }
                isTableTooltip={false}
              />
              <GeneralTableHeaderCell headerKey="table.amount" />
              <GeneralTableHeaderCell headerKey="table.usdValue" />
            </TableRow>
          </TableHead>
          {filteredCoins.length > 0 ? (
            <VirtualizedTableBody
              estimatedRowHeight={60}
              virtualizationThreshold={15}
            >
              {coinRows}
            </VirtualizedTableBody>
          ) : (
            <GeneralTableBody>
              <TableRow>
                <GeneralTableCell colSpan={7} sx={{textAlign: "center", py: 3}}>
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
    </>
  );
}
