import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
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
import HashButton, {HashType} from "../../../../components/HashButton";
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
import {monoKicker, radii, tabularNums} from "../../../../themes/tokens";
import {truncateAddress} from "../../../utils";
import {buildTopCounterpartiesBreakdown} from "./analyticsUtils";
import {formatDateKeyInTimeZone, formatHeatmapDate} from "./heatmapUtils";
import SamplingNoticeBanner from "./SamplingNoticeBanner";
import {HeatmapLoadingSkeleton} from "./TransactionHeatmap";

type TopCounterpartiesSubTabProps = {
  address: string;
};

const TOP_BAR_COUNT = 6;

export default function TopCounterpartiesSubTab({
  address,
}: TopCounterpartiesSubTabProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const {t, locale, timestampTimeZone, formatInteger, formatNumber} =
    useTranslation();
  const networkName = useNetworkName();
  const knownAddresses = useKnownAddresses();
  const knownBranding = useMemo(
    () => getKnownAddressBrandingMap(networkName),
    [networkName],
  );

  const {data, isLoading, isError, refetch} =
    useGetAccountTransactionHeatmap(address);

  const summary = useMemo(
    () =>
      buildTopCounterpartiesBreakdown(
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
        title={t("accountAnalytics.counterparties.errorTitle")}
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
        icon={<PeopleOutlinedIcon sx={{fontSize: 32}} />}
        title={t("accountAnalytics.counterparties.emptyTitle")}
        description={t("accountAnalytics.counterparties.emptyDescription")}
      />
    );
  }

  const barFill = isDark ? "#BADBEE" : "#1F5478";
  const barTrack = isDark ? "#21201C" : "#EBEDF0";
  const topBarEntries = summary.entries.slice(0, TOP_BAR_COUNT);
  const topCounterpartyLabel = summary.topEntry
    ? (summary.topEntry.knownLabel ?? truncateAddress(summary.topEntry.address))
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
          label={t("accountAnalytics.counterparties.kpi.unique")}
          value={formatInteger(summary.uniqueCounterpartiesCount)}
          tooltip={t("accountAnalytics.counterparties.kpi.uniqueTooltip")}
        />
        <StatTile
          label={t("accountAnalytics.counterparties.kpi.topCounterparty")}
          value={topCounterpartyLabel}
          tooltip={
            summary.topEntry
              ? t(
                  "accountAnalytics.counterparties.kpi.topCounterpartyTooltip",
                  {
                    count: formatInteger(summary.topEntry.txCount),
                    share: formatNumber(summary.topEntry.sharePercent, {
                      maximumFractionDigits: 1,
                    }),
                  },
                )
              : undefined
          }
        />
        <StatTile
          label={t("accountAnalytics.counterparties.kpi.incoming")}
          value={formatInteger(summary.totalIncomingCount)}
          tooltip={t("accountAnalytics.counterparties.kpi.incomingTooltip")}
        />
        <StatTile
          label={t("accountAnalytics.counterparties.kpi.outgoing")}
          value={formatInteger(summary.totalOutgoingCount)}
          tooltip={t("accountAnalytics.counterparties.kpi.outgoingTooltip")}
        />
      </Box>

      <SamplingNoticeBanner data={data} />

      {/* Visual bar breakdown of top counterparties */}
      <Surface padding="md">
        <SectionHeader
          title={t("accountAnalytics.counterparties.title")}
          subtitle={t("accountAnalytics.counterparties.subtitle", {
            count: formatInteger(data.transactions.length),
          })}
        />

        <Stack spacing={1.5} sx={{mt: 2.5}}>
          {topBarEntries.map((entry) => (
            <Box key={entry.address}>
              <Stack
                direction="row"
                spacing={1}
                sx={{
                  justifyContent: "space-between",
                  alignItems: "center",
                  mb: 0.5,
                }}
              >
                <Box sx={{minWidth: 0, flex: 1}}>
                  <HashButton
                    hash={entry.address}
                    type={HashType.ACCOUNT}
                    size="large"
                    resolveName={true}
                  />
                </Box>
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
                    width: `${Math.min(Math.max(entry.sharePercent, 1.5), 100)}%`,
                    bgcolor: barFill,
                    borderRadius: `${radii.xs}px`,
                  }}
                />
              </Box>
            </Box>
          ))}
        </Stack>
      </Surface>

      {/* Full top counterparties table */}
      <Surface padding="none">
        <Box sx={{overflowX: "auto"}}>
          <Table
            size="small"
            aria-label={t("accountAnalytics.counterparties.tableAriaLabel")}
          >
            <TableHead>
              <TableRow>
                <TableCell sx={{...monoKicker, width: 48}}>#</TableCell>
                <TableCell sx={monoKicker}>
                  {t("accountAnalytics.counterparties.columns.address")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.counterparties.columns.transactions")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.counterparties.columns.incoming")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.counterparties.columns.outgoing")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.counterparties.columns.share")}
                </TableCell>
                <TableCell align="right" sx={monoKicker}>
                  {t("accountAnalytics.counterparties.columns.lastActive")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {summary.entries.map((entry, idx) => {
                const lastActiveKey = formatDateKeyInTimeZone(
                  entry.lastSeenMs,
                  timestampTimeZone,
                );
                return (
                  <TableRow
                    key={entry.address}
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
                      <HashButton
                        hash={entry.address}
                        type={HashType.ACCOUNT}
                        size="large"
                        resolveName={true}
                      />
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
                      {formatInteger(entry.incomingCount)}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        ...tabularNums,
                        fontSize: "0.8125rem",
                        color: "text.secondary",
                      }}
                    >
                      {formatInteger(entry.outgoingCount)}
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
                    <TableCell
                      align="right"
                      sx={{
                        ...tabularNums,
                        fontSize: "0.8125rem",
                        color: "text.secondary",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatHeatmapDate(lastActiveKey, locale)}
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
