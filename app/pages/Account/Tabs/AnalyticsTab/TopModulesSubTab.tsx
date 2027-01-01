import ExtensionOutlinedIcon from "@mui/icons-material/ExtensionOutlined";
import {
  Box,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useTheme,
} from "@mui/material";
import {useMemo} from "react";
import {useGetAccountTransactionHeatmap} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {
  EmptyState,
  ErrorState,
  SectionHeader,
  StatTile,
  Surface,
} from "../../../../components/ui";
import {getKnownAddressBrandingMap} from "../../../../data";
import {useKnownAddresses} from "../../../../data/hooks";
import {useNetworkName} from "../../../../global-config/GlobalConfig";
import {useTranslation} from "../../../../i18n";
import {Link} from "../../../../routing";
import {monoKicker, radii, tabularNums} from "../../../../themes/tokens";
import {fontFamilyMono} from "../../../../themes/typography";
import {truncateAddress} from "../../../utils";
import {buildTopModulesBreakdown} from "./analyticsUtils";
import SamplingNoticeBanner from "./SamplingNoticeBanner";
import {HeatmapLoadingSkeleton} from "./TransactionHeatmap";

type TopModulesSubTabProps = {
  address: string;
};

const TOP_BAR_COUNT = 6;

export default function TopModulesSubTab({address}: TopModulesSubTabProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const {t, formatInteger, formatNumber} = useTranslation();
  const networkName = useNetworkName();
  const knownAddresses = useKnownAddresses();
  const knownBranding = useMemo(
    () => getKnownAddressBrandingMap(networkName),
    [networkName],
  );

  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useGetAccountTransactionHeatmap(address);

  const summary = useMemo(
    () =>
      buildTopModulesBreakdown(
        data?.transactions ?? [],
        knownAddresses,
        knownBranding,
      ),
    [data?.transactions, knownAddresses, knownBranding],
  );

  if (isLoading) {
    return <HeatmapLoadingSkeleton />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title={t("accountAnalytics.modules.errorTitle")}
        description={t("accountAnalytics.heatmap.errorDescription")}
        onRetry={() => {
          void refetch();
        }}
        retryLabel={t("common.tryAgain")}
      />
    );
  }

  if (summary.entries.length === 0) {
    return (
      <EmptyState
        icon={<ExtensionOutlinedIcon sx={{fontSize: 32}} />}
        title={t("accountAnalytics.modules.emptyTitle")}
        description={t("accountAnalytics.modules.emptyDescription")}
      />
    );
  }

  const barFill = isDark ? "#BADBEE" : "#1F5478";
  const barTrack = isDark ? "#21201C" : "#EBEDF0";
  const topBarEntries = summary.entries.slice(0, TOP_BAR_COUNT);
  const topLabel = summary.topEntry
    ? (summary.topEntry.knownLabel ??
      (summary.topEntry.moduleName
        ? summary.topEntry.moduleName
        : truncateAddress(summary.topEntry.contractAddress)))
    : "—";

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
          label={t("accountAnalytics.modules.kpi.uniqueContracts")}
          value={formatInteger(summary.uniqueContractsCount)}
          tooltip={t("accountAnalytics.modules.kpi.uniqueContractsTooltip")}
        />
        <StatTile
          label={t("accountAnalytics.modules.kpi.uniqueModules")}
          value={formatInteger(summary.uniqueModulesCount)}
          tooltip={t("accountAnalytics.modules.kpi.uniqueModulesTooltip")}
        />
        <StatTile
          label={t("accountAnalytics.modules.kpi.topModule")}
          value={topLabel}
          tooltip={
            summary.topEntry
              ? t("accountAnalytics.modules.kpi.topModuleTooltip", {
                  count: formatInteger(summary.topEntry.txCount),
                  share: formatNumber(summary.topEntry.sharePercent, {
                    maximumFractionDigits: 1,
                  }),
                })
              : undefined
          }
        />
        <StatTile
          label={t("accountAnalytics.modules.kpi.categorizedTxns")}
          value={t("accountAnalytics.heatmap.kpi.activeDaysValue", {
            active: formatInteger(summary.totalCategorizedTxns),
            total: formatInteger(summary.totalSampledTxns),
          })}
          tooltip={t("accountAnalytics.modules.kpi.categorizedTxnsTooltip")}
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

      {/* Visual horizontal bar breakdown */}
      <Surface padding="md">
        <SectionHeader
          title={t("accountAnalytics.modules.title")}
          subtitle={t("accountAnalytics.modules.subtitle", {
            count: formatInteger(summary.totalCategorizedTxns),
          })}
        />

        <Stack spacing={1.5} sx={{mt: 2.5}}>
          {topBarEntries.map((entry) => {
            const displayName =
              entry.knownLabel ?? truncateAddress(entry.contractAddress);
            const modulePath = entry.moduleName
              ? `/account/${entry.contractAddress}/modules/code/${entry.moduleName}`
              : `/account/${entry.contractAddress}/modules/packages`;

            return (
              <Box key={entry.key}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    mb: 0.5,
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{alignItems: "center", minWidth: 0, flex: 1}}
                  >
                    {entry.branding?.icon && (
                      <Box
                        component="img"
                        src={entry.branding.icon}
                        alt={displayName}
                        sx={{
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          flexShrink: 0,
                          objectFit: "contain",
                        }}
                      />
                    )}
                    <Link
                      to={modulePath}
                      style={{
                        color: "inherit",
                        textDecoration: "none",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <Typography
                        component="span"
                        sx={{
                          fontSize: "0.875rem",
                          fontWeight: 500,
                          "&:hover": {textDecoration: "underline"},
                        }}
                      >
                        {displayName}
                      </Typography>
                      {entry.moduleName && (
                        <Typography
                          component="span"
                          sx={{
                            ml: 0.75,
                            fontFamily: fontFamilyMono,
                            fontSize: "0.78rem",
                            color: "text.secondary",
                          }}
                        >
                          ::{entry.moduleName}
                        </Typography>
                      )}
                    </Link>
                  </Stack>
                  <Typography
                    sx={{
                      ...tabularNums,
                      fontSize: "0.8125rem",
                      color: "text.secondary",
                      flexShrink: 0,
                    }}
                  >
                    {formatInteger(entry.txCount)} (
                    {formatNumber(entry.sharePercent, {
                      maximumFractionDigits: 1,
                    })}
                    %)
                  </Typography>
                </Stack>
                <Box
                  aria-hidden="true"
                  sx={{
                    height: 6,
                    width: "100%",
                    borderRadius: `${radii.xs}px`,
                    bgcolor: barTrack,
                    overflow: "hidden",
                  }}
                >
                  <Box
                    sx={{
                      height: "100%",
                      width: `${Math.max(entry.sharePercent, 1.5)}%`,
                      bgcolor: barFill,
                      borderRadius: `${radii.xs}px`,
                    }}
                  />
                </Box>
              </Box>
            );
          })}
        </Stack>
      </Surface>

      {/* Clickable full breakdown table */}
      <Surface padding="none">
        <Box sx={{overflowX: "auto"}}>
          <Table
            size="small"
            aria-label={t("accountAnalytics.modules.tableAriaLabel")}
          >
            <TableHead>
              <TableRow>
                <TableCell sx={{...monoKicker, width: 48}}>#</TableCell>
                <TableCell sx={monoKicker}>
                  {t("accountAnalytics.modules.columns.contract")}
                </TableCell>
                <TableCell sx={monoKicker}>
                  {t("accountAnalytics.modules.columns.module")}
                </TableCell>
                <TableCell sx={monoKicker}>
                  {t("accountAnalytics.modules.columns.topFunction")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.modules.columns.transactions")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.modules.columns.share")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {summary.entries.map((entry, idx) => {
                const displayName =
                  entry.knownLabel ?? truncateAddress(entry.contractAddress);
                const modulePath = entry.moduleName
                  ? `/account/${entry.contractAddress}/modules/code/${entry.moduleName}`
                  : `/account/${entry.contractAddress}/modules/packages`;

                return (
                  <TableRow
                    key={entry.key}
                    hover
                    sx={{"&:last-child td": {borderBottom: 0}}}
                  >
                    <TableCell
                      sx={{
                        ...tabularNums,
                        color: "text.secondary",
                        fontSize: "0.8125rem",
                      }}
                    >
                      {formatInteger(idx + 1)}
                    </TableCell>
                    <TableCell>
                      <Link
                        to={`/account/${entry.contractAddress}`}
                        style={{color: "inherit", textDecoration: "none"}}
                      >
                        <Stack
                          direction="row"
                          spacing={1}
                          sx={{alignItems: "center"}}
                        >
                          {entry.branding?.icon && (
                            <Box
                              component="img"
                              src={entry.branding.icon}
                              alt={displayName}
                              sx={{
                                width: 18,
                                height: 18,
                                borderRadius: "50%",
                                flexShrink: 0,
                                objectFit: "contain",
                              }}
                            />
                          )}
                          <Typography
                            sx={{
                              fontSize: "0.85rem",
                              fontWeight: entry.knownLabel ? 500 : 400,
                              fontFamily: entry.knownLabel
                                ? undefined
                                : fontFamilyMono,
                              "&:hover": {textDecoration: "underline"},
                            }}
                          >
                            {displayName}
                          </Typography>
                        </Stack>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Link
                        to={modulePath}
                        style={{color: "inherit", textDecoration: "none"}}
                      >
                        <Typography
                          sx={{
                            fontFamily: fontFamilyMono,
                            fontSize: "0.8125rem",
                            color: "primary.main",
                            "&:hover": {textDecoration: "underline"},
                          }}
                        >
                          {entry.moduleName ?? "—"}
                        </Typography>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Typography
                        sx={{
                          fontFamily: fontFamilyMono,
                          fontSize: "0.78rem",
                          color: "text.secondary",
                        }}
                      >
                        {entry.topFunction ?? "—"}
                      </Typography>
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{...tabularNums, fontSize: "0.85rem"}}
                    >
                      {formatInteger(entry.txCount)}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        ...tabularNums,
                        fontSize: "0.8125rem",
                        color: "text.secondary",
                      }}
                    >
                      {formatNumber(entry.sharePercent, {
                        maximumFractionDigits: 1,
                      })}
                      %
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      </Surface>
    </Stack>
  );
}
