import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {Alert, Typography, useTheme} from "@mui/material";
import {useMemo} from "react";
import type {AccountTransactionHeatmapData} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {useTranslation} from "../../../../i18n";
import {radii} from "../../../../themes/tokens";
import {getSampledDateBounds} from "./analyticsUtils";
import {formatHeatmapDate} from "./heatmapUtils";

type SamplingNoticeBannerProps = {
  data: AccountTransactionHeatmapData;
};

export default function SamplingNoticeBanner({
  data,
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
        {t(
          data.isPartialError
            ? "accountAnalytics.heatmap.partialErrorNotice"
            : "accountAnalytics.heatmap.truncatedNotice",
          {
            count: formatInteger(data.transactions.length),
            start: formatHeatmapDate(sampledBounds.oldestDateKey, locale),
            end: formatHeatmapDate(sampledBounds.newestDateKey, locale),
          },
        )}
      </Typography>
    </Alert>
  );
}
