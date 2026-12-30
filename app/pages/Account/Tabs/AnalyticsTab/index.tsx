import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import ExtensionOutlinedIcon from "@mui/icons-material/ExtensionOutlined";
import LocalGasStationOutlinedIcon from "@mui/icons-material/LocalGasStationOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import {Box, Stack} from "@mui/material";
import type React from "react";
import {lazy, Suspense, useState} from "react";
import type {Types} from "~/types/aptos";
import {useGetIsGraphqlClientSupported} from "../../../../api/hooks/useGraphqlClient";
import StyledTab from "../../../../components/StyledTab";
import StyledTabs from "../../../../components/StyledTabs";
import {EmptyState} from "../../../../components/ui";
import {useTranslation} from "../../../../i18n";
import {assertNever} from "../../../../utils";
import TransactionHeatmap, {HeatmapLoadingSkeleton} from "./TransactionHeatmap";

const TopModulesSubTab = lazy(() => import("./TopModulesSubTab"));
const TopCounterpartiesSubTab = lazy(() => import("./TopCounterpartiesSubTab"));
const GasAndActivitySubTab = lazy(() => import("./GasAndActivitySubTab"));

export const ANALYTICS_SUB_TABS = [
  "heatmap",
  "modules",
  "counterparties",
  "gas",
] as const;
export type AnalyticsSubTab = (typeof ANALYTICS_SUB_TABS)[number];

function getSubTabLabel(
  value: AnalyticsSubTab,
  t: (key: string) => string,
): string {
  switch (value) {
    case "heatmap":
      return t("accountAnalytics.subTabs.heatmap");
    case "modules":
      return t("accountAnalytics.subTabs.modules");
    case "counterparties":
      return t("accountAnalytics.subTabs.counterparties");
    case "gas":
      return t("accountAnalytics.subTabs.gas");
    default:
      return assertNever(value);
  }
}

function getSubTabIcon(value: AnalyticsSubTab): React.JSX.Element {
  switch (value) {
    case "heatmap":
      return <CalendarMonthOutlinedIcon fontSize="small" />;
    case "modules":
      return <ExtensionOutlinedIcon fontSize="small" />;
    case "counterparties":
      return <PeopleOutlinedIcon fontSize="small" />;
    case "gas":
      return <LocalGasStationOutlinedIcon fontSize="small" />;
    default:
      return assertNever(value);
  }
}

function renderSubTab(subTab: AnalyticsSubTab, address: string) {
  switch (subTab) {
    case "heatmap":
      return <TransactionHeatmap address={address} />;
    case "modules":
      return (
        <Suspense fallback={<HeatmapLoadingSkeleton />}>
          <TopModulesSubTab address={address} />
        </Suspense>
      );
    case "counterparties":
      return (
        <Suspense fallback={<HeatmapLoadingSkeleton />}>
          <TopCounterpartiesSubTab address={address} />
        </Suspense>
      );
    case "gas":
      return (
        <Suspense fallback={<HeatmapLoadingSkeleton />}>
          <GasAndActivitySubTab address={address} />
        </Suspense>
      );
    default:
      return assertNever(subTab);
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
      <Box>{renderSubTab(subTab, address)}</Box>
    </Stack>
  );
}
