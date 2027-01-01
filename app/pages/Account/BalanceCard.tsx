import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import OpenInNew from "@mui/icons-material/OpenInNew";
import {
  Box,
  FormControl,
  IconButton,
  Link,
  MenuItem,
  Select,
  type SelectChangeEvent,
  Skeleton,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import {useState} from "react";
import {useGetAccountAPTBalance} from "../../api/hooks/useGetAccountAPTBalance";
import {NON_ZERO_COINS_MAX_PAGES} from "../../api/hooks/useGetAccountCoins";
import {Card} from "../../components/Card";
import {getFormattedBalanceStr} from "../../components/IndividualPageContent/ContentValue/CurrencyValue";
import {BalanceCardSkeleton} from "../../components/PageLoadSkeletons";
import StyledTooltip from "../../components/StyledTooltip";
import {useNetworkName} from "../../global-config/GlobalConfig";
import {useTranslation} from "../../i18n";
import {monoKicker, tabularNums} from "../../themes/tokens";
import {useGetAccountPortfolioUsd} from "./hooks/useGetAccountPortfolioUsd";

type BalanceCardProps = {
  address: string;
  /** True when the account Assets (`coins`) tab is active; non-coins tabs cap eager portfolio pagination to 1 page. */
  isCoinsTab?: boolean;
};

type PortfolioProvider = "lightscan" | "yieldai";

const portfolioProviders: Record<
  PortfolioProvider,
  {label: string; getUrl: (address: string) => string}
> = {
  lightscan: {
    label: "Lightscan",
    getUrl: (address) => `https://aptos.lightscan.one/portfolio/${address}`,
  },
  yieldai: {
    label: "Yield AI",
    getUrl: (address) => `https://yieldai.app/portfolio/${address}`,
  },
};

export default function BalanceCard({
  address,
  isCoinsTab = false,
}: BalanceCardProps) {
  const {t, locale, formatNumber, formatInteger} = useTranslation();
  const theme = useTheme();
  const balance = useGetAccountAPTBalance(address);
  const networkName = useNetworkName();
  const portfolio = useGetAccountPortfolioUsd(address, {
    maxPages: isCoinsTab ? NON_ZERO_COINS_MAX_PAGES : 1,
  });
  const price = portfolio.aptPriceUsd;
  const [portfolioProvider, setPortfolioProvider] =
    useState<PortfolioProvider>("yieldai");

  const handleProviderChange = (event: SelectChangeEvent) => {
    setPortfolioProvider(event.target.value as PortfolioProvider);
  };

  const balanceUSD =
    balance.data && price !== null
      ? (Number(balance.data) * Number(price)) / 10e7
      : null;

  const totalPortfolioUsd = portfolio.summary.totalUsd;
  const pricedAssetCount = portfolio.summary.pricedAssetCount;
  const showPortfolioSection =
    networkName === "mainnet" &&
    (portfolio.isLoading || totalPortfolioUsd !== null);

  const selectedProvider = portfolioProviders[portfolioProvider];

  if (balance.isLoading || balance.isPending) {
    return <BalanceCardSkeleton />;
  }

  return balance.data ? (
    <Card sx={{height: "auto"}}>
      <Stack
        spacing={1.25}
        sx={{
          marginY: 0.25,
        }}
      >
        <Stack
          direction="row"
          spacing={0.75}
          sx={{
            alignItems: "center",
          }}
        >
          <Typography
            color={theme.palette.text.secondary}
            sx={{
              ...monoKicker,
            }}
          >
            {t("accountUi.balance")}
          </Typography>
          <StyledTooltip
            title={
              networkName === "mainnet"
                ? t("accountUi.balanceTipWithUsd", {
                    price: `$${formatNumber(price ?? 0, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`,
                  })
                : t("accountUi.balanceTip")
            }
          >
            <IconButton
              size="small"
              aria-label={t("common.learnMore")}
              sx={{p: 0.25, color: theme.palette.text.secondary}}
            >
              <InfoOutlinedIcon sx={{fontSize: 14}} />
            </IconButton>
          </StyledTooltip>
        </Stack>

        {/* APT balance */}
        <Typography
          sx={{
            ...tabularNums,
            fontSize: "1.25rem",
            fontWeight: 500,
            letterSpacing: "-0.02em",
            lineHeight: 1.2,
          }}
        >
          {`${getFormattedBalanceStr(balance.data, undefined, undefined, locale)} APT`}
        </Typography>

        {/* APT USD value */}
        {networkName === "mainnet" && balanceUSD !== null && (
          <Typography
            color={theme.palette.text.secondary}
            sx={{
              ...tabularNums,
              fontSize: "0.8125rem",
            }}
          >
            $
            {formatNumber(balanceUSD, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {t("common.usd")}
          </Typography>
        )}

        {/* Total Portfolio USD (Mainnet verified & recognized coins/FAs, progressive non-blocking) */}
        {showPortfolioSection && (
          <Box
            sx={{
              pt: 1,
              borderTop: `1px solid ${theme.palette.divider}`,
            }}
          >
            <Stack
              direction="row"
              spacing={0.5}
              sx={{alignItems: "center", mb: 0.25}}
            >
              <Typography
                color={theme.palette.text.secondary}
                sx={{
                  ...monoKicker,
                }}
              >
                {t("accountUi.totalPortfolio")}
              </Typography>
              <StyledTooltip title={t("accountUi.totalPortfolioTip")}>
                <IconButton
                  size="small"
                  aria-label={t("common.learnMore")}
                  sx={{p: 0.25, color: theme.palette.text.secondary}}
                >
                  <InfoOutlinedIcon sx={{fontSize: 14}} />
                </IconButton>
              </StyledTooltip>
            </Stack>
            {portfolio.isLoading && totalPortfolioUsd === null ? (
              <Skeleton variant="text" width={120} height={24} />
            ) : totalPortfolioUsd !== null ? (
              <Stack
                direction="row"
                spacing={1}
                sx={{
                  alignItems: "baseline",
                  flexWrap: "wrap",
                }}
              >
                <Typography
                  sx={{
                    ...tabularNums,
                    fontSize: "1rem",
                    fontWeight: 500,
                    letterSpacing: "-0.015em",
                  }}
                >
                  $
                  {formatNumber(totalPortfolioUsd, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                  {portfolio.isPartial ? "+" : ""} {t("common.usd")}
                </Typography>
                <Typography
                  color={theme.palette.text.secondary}
                  sx={{
                    ...tabularNums,
                    fontSize: "0.75rem",
                  }}
                >
                  {pricedAssetCount === 1
                    ? t("accountUi.portfolioAssetsOne", {
                        count: formatInteger(pricedAssetCount),
                      })
                    : t("accountUi.portfolioAssetsMany", {
                        count: formatInteger(pricedAssetCount),
                      })}
                </Typography>
              </Stack>
            ) : null}
          </Box>
        )}

        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
            pt: 1,
            borderTop: `1px solid ${theme.palette.divider}`,
          }}
        >
          <Typography
            id="defi-positions-provider-label"
            color={theme.palette.text.secondary}
            sx={{
              fontSize: 12,
            }}
          >
            {t("accountUi.defiPositionsOn")}
          </Typography>
          <FormControl size="small" sx={{minWidth: 100}}>
            <Select
              value={portfolioProvider}
              onChange={handleProviderChange}
              inputProps={{"aria-labelledby": "defi-positions-provider-label"}}
              sx={{
                fontSize: 12,
                color: theme.palette.text.primary,
                "& .MuiOutlinedInput-notchedOutline": {
                  borderColor: theme.palette.divider,
                },
                "&:hover .MuiOutlinedInput-notchedOutline": {
                  borderColor: theme.palette.primary.main,
                },
                "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                  borderColor: theme.palette.primary.main,
                },
                "& .MuiSelect-select": {
                  py: 0.5,
                  px: 1,
                },
              }}
            >
              {(Object.keys(portfolioProviders) as PortfolioProvider[]).map(
                (provider) => (
                  <MenuItem key={provider} value={provider} sx={{fontSize: 12}}>
                    {portfolioProviders[provider].label}
                  </MenuItem>
                ),
              )}
            </Select>
          </FormControl>
          <Link
            href={selectedProvider.getUrl(address)}
            underline="none"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("accountUi.openPortfolioAria", {
              name: selectedProvider.label,
            })}
            sx={{
              fontSize: 12,
            }}
          >
            <OpenInNew sx={{fontSize: 12}} />
          </Link>
        </Stack>
      </Stack>
    </Card>
  ) : null;
}
