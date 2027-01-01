import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {
  Alert,
  Button,
  CircularProgress,
  Typography,
  useTheme,
} from "@mui/material";
import {useMemo} from "react";
import type {AccountTransactionHeatmapData} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {useTranslation} from "../../../../i18n";
import {getSubtleSurfaceBg, radii} from "../../../../themes/tokens";
import {getSampledDateBounds} from "./analyticsUtils";
import {formatHeatmapDate} from "./heatmapUtils";

type SamplingNoticeBannerProps = {
  data: AccountTransactionHeatmapData;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
};

export default function SamplingNoticeBanner({
  data,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}: SamplingNoticeBannerProps) {
  const theme = useTheme();
  const {t, locale, timestampTimeZone, formatInteger} = useTranslation();

  const sampledBounds = useMemo(
    () => getSampledDateBounds(data.transactions, timestampTimeZone),
    [data.transactions, timestampTimeZone],
  );

  if (!data.isTruncated || !sampledBounds) {
    return null;
  }

  return (
    <Alert
      severity={data.isPartialError ? "warning" : "info"}
      icon={<InfoOutlinedIcon fontSize="small" />}
      action={
        hasMore && onLoadMore ? (
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            disabled={isLoadingMore}
            onClick={onLoadMore}
            startIcon={
              isLoadingMore ? (
                <CircularProgress size={14} color="inherit" />
              ) : undefined
            }
            sx={{
              whiteSpace: "nowrap",
              flexShrink: 0,
              textTransform: "none",
              borderColor: theme.palette.divider,
              fontSize: "0.78rem",
            }}
          >
            {isLoadingMore
              ? t("accountAnalytics.heatmap.loadingOlderHistory")
              : t("accountAnalytics.heatmap.loadOlderHistory")}
          </Button>
        ) : undefined
      }
      sx={{
        alignItems: "center",
        borderRadius: `${radii.md}px`,
        border: `1px solid ${theme.palette.divider}`,
        backgroundColor: getSubtleSurfaceBg(theme.palette.mode),
        color: theme.palette.text.primary,
        "& .MuiAlert-icon": {
          color: theme.palette.primary.main,
        },
        "& .MuiAlert-action": {
          pt: 0,
          alignItems: "center",
        },
      }}
    >
      <Typography variant="body2" sx={{fontSize: "0.8125rem"}}>
        {t(
          data.isPartialError
            ? "accountAnalytics.heatmap.partialErrorNotice"
            : "accountAnalytics.heatmap.truncatedNotice",
          {
            count: formatInteger(data.transactions.length),
            start: formatHeatmapDate(
              sampledBounds.oldestDateKey,
              locale,
              "medium",
            ),
            end: formatHeatmapDate(
              sampledBounds.newestDateKey,
              locale,
              "medium",
            ),
          },
        )}
      </Typography>
    </Alert>
  );
}
