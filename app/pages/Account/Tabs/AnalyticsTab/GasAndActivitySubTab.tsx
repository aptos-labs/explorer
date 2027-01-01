import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import LocalGasStationOutlinedIcon from "@mui/icons-material/LocalGasStationOutlined";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  MenuItem,
  Select,
  type SelectChangeEvent,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  type ChartOptions,
  Legend,
  LinearScale,
  Title,
  Tooltip,
} from "chart.js";
import {useMemo, useState} from "react";
import {Bar} from "react-chartjs-2";
import {
  useGetAccountAnalyticsGas,
  useGetAccountTransactionHeatmap,
} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {useGetPrice} from "../../../../api/hooks/useGetPrice";
import {
  EmptyState,
  ErrorState,
  SectionHeader,
  StatTile,
  Surface,
} from "../../../../components/ui";
import {useNetworkName} from "../../../../global-config/GlobalConfig";
import {useTranslation} from "../../../../i18n";
import {radii} from "../../../../themes/tokens";
import {fontFamilyMono} from "../../../../themes/typography";
import {
  buildGasAndActivitySeries,
  formatGasApt,
  type GasActivityRange,
} from "./analyticsUtils";
import {formatHeatmapDate} from "./heatmapUtils";
import SamplingNoticeBanner from "./SamplingNoticeBanner";
import {HeatmapLoadingSkeleton} from "./TransactionHeatmap";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
);

type GasAndActivitySubTabProps = {
  address: string;
};

export default function GasAndActivitySubTab({
  address,
}: GasAndActivitySubTabProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const {t, locale, timestampTimeZone, formatInteger, formatNumber} =
    useTranslation();
  const networkName = useNetworkName();
  const isMainnet = networkName === "mainnet";

  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useGetAccountTransactionHeatmap(address);
  const {
    transactions: gasTransactions,
    isFetching: isGasFetching,
    isError: isGasError,
    refetch: refetchGas,
  } = useGetAccountAnalyticsGas(address, data?.transactions ?? [], {
    enabled: Boolean(data && data.transactions.length > 0),
    pageVersionChunks: data?.pageVersionChunks,
  });
  const {data: aptPriceUsd} = useGetPrice("aptos", {enabled: isMainnet});

  const [range, setRange] = useState<GasActivityRange>("rolling-90");

  const summary = useMemo(
    () =>
      buildGasAndActivitySeries(
        gasTransactions,
        range,
        timestampTimeZone,
        isMainnet ? (aptPriceUsd ?? null) : null,
      ),
    [gasTransactions, range, timestampTimeZone, isMainnet, aptPriceUsd],
  );

  const labels = useMemo(
    () => summary.points.map((p) => formatHeatmapDate(p.dateKey, locale)),
    [summary.points, locale],
  );

  const gasDataset = useMemo(
    () => summary.points.map((p) => p.gasApt),
    [summary.points],
  );

  const txDataset = useMemo(
    () => summary.points.map((p) => p.txCount),
    [summary.points],
  );

  const tickColor = theme.palette.text.secondary;
  const gridColor = isDark
    ? "rgba(255, 255, 255, 0.06)"
    : "rgba(15, 14, 11, 0.06)";
  const gasBarColor = isDark ? "#BADBEE" : "#1F5478";
  const txBarColor = isDark ? "#7EAAC4" : "#3E7BA3";
  const tooltipBg = isDark ? "#171612" : "#FFFFFF";
  const tooltipText = theme.palette.text.primary;
  const tooltipBorder = theme.palette.divider;

  const gasChartOptions = useMemo<ChartOptions<"bar">>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: {mode: "index", intersect: false},
      plugins: {
        legend: {display: false},
        tooltip: {
          backgroundColor: tooltipBg,
          titleColor: tooltipText,
          bodyColor: tooltipText,
          borderColor: tooltipBorder,
          borderWidth: 1,
          callbacks: {
            label: (ctx) => {
              const point = summary.points[ctx.dataIndex];
              if (!point) return "";
              const aptStr = `${formatGasApt(point.gasApt, formatNumber)} APT`;
              if (point.gasUsd !== null && point.gasApt > 0) {
                const usdStr =
                  point.gasUsd < 0.01
                    ? "<$0.01"
                    : `$${formatNumber(point.gasUsd, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`;
                return `${aptStr} (${usdStr} ${t("common.usd")})`;
              }
              return aptStr;
            },
          },
        },
      },
      scales: {
        x: {
          grid: {display: false},
          ticks: {
            color: tickColor,
            maxTicksLimit: 6,
            maxRotation: 0,
            font: {family: fontFamilyMono, size: 10},
          },
        },
        y: {
          beginAtZero: true,
          grid: {color: gridColor},
          ticks: {
            color: tickColor,
            maxTicksLimit: 4,
            font: {family: fontFamilyMono, size: 10},
            callback: (val) => {
              const n = typeof val === "string" ? Number.parseFloat(val) : val;
              return formatGasApt(n, formatNumber);
            },
          },
        },
      },
    }),
    [
      tooltipBg,
      tooltipText,
      tooltipBorder,
      summary.points,
      formatNumber,
      t,
      tickColor,
      gridColor,
    ],
  );

  const txChartOptions = useMemo<ChartOptions<"bar">>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: {mode: "index", intersect: false},
      plugins: {
        legend: {display: false},
        tooltip: {
          backgroundColor: tooltipBg,
          titleColor: tooltipText,
          bodyColor: tooltipText,
          borderColor: tooltipBorder,
          borderWidth: 1,
          callbacks: {
            label: (ctx) => {
              const count = Number(ctx.parsed.y ?? 0);
              if (count === 0) return t("accountAnalytics.heatmap.cell.noTxns");
              if (count === 1) {
                return t("accountAnalytics.heatmap.cell.oneTxn", {
                  count: formatInteger(count),
                });
              }
              return t("accountAnalytics.heatmap.cell.manyTxns", {
                count: formatInteger(count),
              });
            },
          },
        },
      },
      scales: {
        x: {
          grid: {display: false},
          ticks: {
            color: tickColor,
            maxTicksLimit: 6,
            maxRotation: 0,
            font: {family: fontFamilyMono, size: 10},
          },
        },
        y: {
          beginAtZero: true,
          grid: {color: gridColor},
          ticks: {
            color: tickColor,
            maxTicksLimit: 4,
            precision: 0,
            font: {family: fontFamilyMono, size: 10},
          },
        },
      },
    }),
    [
      tooltipBg,
      tooltipText,
      tooltipBorder,
      t,
      formatInteger,
      tickColor,
      gridColor,
    ],
  );

  if (isLoading) {
    return <HeatmapLoadingSkeleton />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title={t("accountAnalytics.gas.errorTitle")}
        description={t("accountAnalytics.heatmap.errorDescription")}
        onRetry={() => {
          void refetch();
        }}
        retryLabel={t("common.tryAgain")}
      />
    );
  }

  if (data.transactions.length === 0) {
    const sampledRawRows = data.sampledRawRows ?? 0;
    return (
      <EmptyState
        icon={<LocalGasStationOutlinedIcon sx={{fontSize: 32}} />}
        title={t("accountAnalytics.heatmap.emptyTitle")}
        description={
          sampledRawRows > 0
            ? t("accountAnalytics.heatmap.systemOnlyDescription", {
                count: formatInteger(sampledRawRows),
              })
            : t("accountAnalytics.heatmap.emptyDescription")
        }
      />
    );
  }

  const handleRangeChange = (event: SelectChangeEvent) => {
    setRange(event.target.value as GasActivityRange);
  };

  const totalGasUsdText =
    summary.totalGasUsd !== null
      ? summary.totalGasUsd > 0 && summary.totalGasUsd < 0.01
        ? `<$0.01 ${t("common.usd")}`
        : `$${formatNumber(summary.totalGasUsd, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} ${t("common.usd")}`
      : null;

  const avgGasUsdText =
    summary.avgGasUsd !== null
      ? summary.avgGasUsd > 0 && summary.avgGasUsd < 0.01
        ? `<$0.01 ${t("common.usd")}`
        : `$${formatNumber(summary.avgGasUsd, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
          })} ${t("common.usd")}`
      : null;

  const rangeSubtitle = t("accountAnalytics.heatmap.subtitle", {
    start: formatHeatmapDate(summary.startDateKey, locale),
    end: formatHeatmapDate(summary.endDateKey, locale),
    timeZone: timestampTimeZone,
  });

  return (
    <Stack spacing={2.5}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "repeat(2, minmax(0, 1fr))",
            md: "repeat(4, minmax(0, 1fr))",
          },
          gap: 1.5,
        }}
      >
        <StatTile
          label={t("accountAnalytics.gas.kpi.totalGas")}
          value={`${formatGasApt(summary.totalGasApt, formatNumber)} APT`}
          tooltip={
            totalGasUsdText
              ? t("accountAnalytics.gas.kpi.totalGasWithUsdTooltip", {
                  usd: totalGasUsdText,
                })
              : t("accountAnalytics.gas.kpi.totalGasTooltip")
          }
        />
        <StatTile
          label={t("accountAnalytics.gas.kpi.avgGas")}
          value={`${formatGasApt(summary.avgGasApt, formatNumber)} APT`}
          tooltip={
            avgGasUsdText
              ? t("accountAnalytics.gas.kpi.avgGasWithUsdTooltip", {
                  usd: avgGasUsdText,
                })
              : t("accountAnalytics.gas.kpi.avgGasTooltip")
          }
        />
        <StatTile
          label={t("accountAnalytics.heatmap.kpi.transactions")}
          value={formatInteger(summary.totalTransactions)}
          tooltip={t("accountAnalytics.heatmap.kpi.transactionsTooltip")}
        />
        <StatTile
          label={t("accountAnalytics.heatmap.kpi.activeDays")}
          value={t("accountAnalytics.heatmap.kpi.activeDaysValue", {
            active: formatInteger(summary.activeDays),
            total: formatInteger(summary.totalDays),
          })}
          tooltip={t("accountAnalytics.heatmap.kpi.activeDaysTooltip")}
        />
      </Box>

      <SamplingNoticeBanner
        data={data}
        hasMore={Boolean(hasNextPage)}
        isLoadingMore={Boolean(isFetchingNextPage)}
        onLoadMore={() => {
          void fetchNextPage();
        }}
      />

      {isGasError && summary.totalGasOctas === 0 && (
        <Alert
          severity="warning"
          action={
            <Button
              size="small"
              color="inherit"
              onClick={() => {
                void refetchGas();
              }}
              sx={{textTransform: "none"}}
            >
              {t("common.tryAgain")}
            </Button>
          }
          sx={{
            borderRadius: `${radii.md}px`,
            border: `1px solid ${theme.palette.divider}`,
          }}
        >
          <Typography variant="body2" sx={{fontSize: "0.8125rem"}}>
            {t("accountAnalytics.gas.errorTitle")}
          </Typography>
        </Alert>
      )}

      {summary.gasSource === "transaction" && summary.totalGasOctas > 0 && (
        <Alert
          severity="info"
          icon={<InfoOutlinedIcon fontSize="small" />}
          sx={{
            borderRadius: `${radii.md}px`,
            border: `1px solid ${theme.palette.divider}`,
            bgcolor:
              theme.palette.mode === "dark"
                ? theme.palette.background.paper
                : theme.palette.background.default,
            color: theme.palette.text.primary,
            "& .MuiAlert-icon": {
              color: theme.palette.text.secondary,
            },
          }}
        >
          <Typography variant="body2" sx={{fontSize: "0.8125rem"}}>
            {t("accountAnalytics.gas.txGasSourceNotice")}
          </Typography>
        </Alert>
      )}

      {/* Range selector bar */}
      <Stack
        direction="row"
        sx={{justifyContent: "space-between", alignItems: "center", gap: 2}}
      >
        <Typography
          sx={{
            fontFamily: fontFamilyMono,
            fontSize: "0.75rem",
            color: "text.secondary",
          }}
        >
          {rangeSubtitle}
          {totalGasUsdText ? ` · ≈ ${totalGasUsdText}` : ""}
        </Typography>
        <FormControl size="small" sx={{minWidth: 150}}>
          <Select
            value={range}
            onChange={handleRangeChange}
            inputProps={{
              "aria-label": t("accountAnalytics.heatmap.rangeAriaLabel"),
            }}
            sx={{
              fontFamily: fontFamilyMono,
              fontSize: "0.8rem",
              borderRadius: `${radii.sm}px`,
              "& .MuiSelect-select": {py: 0.75, px: 1.5},
            }}
          >
            <MenuItem value="rolling-30">
              {t("accountAnalytics.gas.rolling30")}
            </MenuItem>
            <MenuItem value="rolling-90">
              {t("accountAnalytics.gas.rolling90")}
            </MenuItem>
            <MenuItem value="rolling-365">
              {t("accountAnalytics.heatmap.rolling365")}
            </MenuItem>
            {summary.availableYears.map((year) => (
              <MenuItem key={year} value={String(year)}>
                {year}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>

      {/* Responsive two-chart grid */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            lg: "repeat(2, minmax(0, 1fr))",
          },
          gap: 2,
        }}
      >
        <Surface padding="md">
          <SectionHeader
            title={t("accountAnalytics.gas.dailyGasTitle")}
            subtitle={t("accountAnalytics.gas.dailyGasSubtitle")}
            actions={
              isGasFetching ? (
                <Stack
                  direction="row"
                  spacing={0.75}
                  sx={{alignItems: "center", color: "text.secondary"}}
                >
                  <CircularProgress size={14} color="inherit" />
                  <Typography variant="caption">
                    {t("accountAnalytics.gas.loadingFees")}
                  </Typography>
                </Stack>
              ) : undefined
            }
          />
          <Box
            sx={{
              position: "relative",
              height: {xs: 210, sm: 240},
              width: "100%",
              mt: 2,
            }}
          >
            <Bar
              options={gasChartOptions}
              data={{
                labels,
                datasets: [
                  {
                    label: t("accountAnalytics.gas.dailyGasTitle"),
                    data: gasDataset,
                    backgroundColor: gasBarColor,
                    borderRadius: 2,
                  },
                ],
              }}
            />
          </Box>
        </Surface>

        <Surface padding="md">
          <SectionHeader
            title={t("accountAnalytics.gas.dailyTxTitle")}
            subtitle={t("accountAnalytics.gas.dailyTxSubtitle")}
          />
          <Box
            sx={{
              position: "relative",
              height: {xs: 210, sm: 240},
              width: "100%",
              mt: 2,
            }}
          >
            <Bar
              options={txChartOptions}
              data={{
                labels,
                datasets: [
                  {
                    label: t("accountAnalytics.gas.dailyTxTitle"),
                    data: txDataset,
                    backgroundColor: txBarColor,
                    borderRadius: 2,
                  },
                ],
              }}
            />
          </Box>
        </Surface>
      </Box>
    </Stack>
  );
}
