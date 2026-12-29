import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import {Box, Stack} from "@mui/material";
import type React from "react";
import {useState} from "react";
import type {Types} from "~/types/aptos";
import {useGetIsGraphqlClientSupported} from "../../../../api/hooks/useGraphqlClient";
import StyledTab from "../../../../components/StyledTab";
import StyledTabs from "../../../../components/StyledTabs";
import {EmptyState} from "../../../../components/ui";
import {useTranslation} from "../../../../i18n";
import {assertNever} from "../../../../utils";
import TransactionHeatmap, {HeatmapLoadingSkeleton} from "./TransactionHeatmap";

const ANALYTICS_SUB_TABS = ["heatmap"] as const;
export type AnalyticsSubTab = (typeof ANALYTICS_SUB_TABS)[number];

function getSubTabLabel(
  value: AnalyticsSubTab,
  t: (key: string) => string,
): string {
  switch (value) {
    case "heatmap":
      return t("accountAnalytics.subTabs.heatmap");
    default:
      return assertNever(value);
  }
}

function getSubTabIcon(value: AnalyticsSubTab): React.JSX.Element {
  switch (value) {
    case "heatmap":
      return <CalendarMonthOutlinedIcon fontSize="small" />;
    default:
      return assertNever(value);
  }
}

type AnalyticsTabProps = {
  address: string;
  accountData?: Types.AccountData | undefined;
  objectData?: Types.MoveResource | undefined;
  resourceData?: Types.MoveResource[] | undefined;
  isObject?: boolean;
};

export default function AnalyticsTab({address}: AnalyticsTabProps) {
  const {t} = useTranslation();
  const isGraphqlClientSupported = useGetIsGraphqlClientSupported();
  const [subTab, setSubTab] = useState<AnalyticsSubTab>("heatmap");

  if (!address) {
    return (
      <Box sx={{mt: 3}}>
        <HeatmapLoadingSkeleton />
      </Box>
    );
  }

  if (!isGraphqlClientSupported) {
    return (
      <Box sx={{mt: 3}}>
        <EmptyState
          icon={<CloudOffOutlinedIcon sx={{fontSize: 32}} />}
          title={t("accountAnalytics.heatmap.unsupportedTitle")}
          description={t("accountAnalytics.heatmap.unsupportedDescription")}
        />
      </Box>
    );
  }

  const handleSubTabChange = (
    _event: React.SyntheticEvent,
    nextValue: AnalyticsSubTab,
  ) => {
    setSubTab(nextValue);
  };

  return (
    <Stack spacing={2.5} sx={{mt: 3}}>
      <Box>
        <StyledTabs
          value={subTab}
          onChange={handleSubTabChange}
          aria-label={t("accountAnalytics.subTabsAriaLabel")}
        >
          {ANALYTICS_SUB_TABS.map((tabKey, idx) => (
            <StyledTab
              key={tabKey}
              secondary
              value={tabKey}
              icon={getSubTabIcon(tabKey)}
              label={getSubTabLabel(tabKey, t)}
              isFirst={idx === 0}
              isLast={idx === ANALYTICS_SUB_TABS.length - 1}
            />
          ))}
        </StyledTabs>
      </Box>
      <Box>
        {subTab === "heatmap" ? (
          <TransactionHeatmap address={address} />
        ) : (
          assertNever(subTab)
        )}
      </Box>
    </Stack>
  );
}
