import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import BarChartOutlinedIcon from "@mui/icons-material/BarChartOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import DynamicFeedIcon from "@mui/icons-material/DynamicFeed";
import ExtensionIcon from "@mui/icons-material/Extension";
import GroupIcon from "@mui/icons-material/Group";
import MonetizationOnOutlinedIcon from "@mui/icons-material/MonetizationOnOutlined";
import WysiwygIcon from "@mui/icons-material/Wysiwyg";
import {Box} from "@mui/material";
import {useParams} from "@tanstack/react-router";
import type * as React from "react";
import {lazy, Suspense, useEffect, useState} from "react";
import type {Types} from "~/types/aptos";
import {
  AnalyticsTabSkeleton,
  ContentRowsSkeleton,
  ResourcesListSkeleton,
  TabStripSkeleton,
} from "../../components/PageLoadSkeletons";
import StyledTab from "../../components/StyledTab";
import StyledTabs from "../../components/StyledTabs";
import {useTranslation} from "../../i18n";
import {useNavigate} from "../../routing";
import {assertNever} from "../../utils";
import {
  ACCOUNT_ANALYTICS_ENABLED,
  rewriteAccountTab,
} from "../../utils/routeRedirects";
import {accountPagePath} from "./Index";
import CoinsTab from "./Tabs/CoinsTab";
import InfoTab from "./Tabs/InfoTab";
import ModulesTab from "./Tabs/ModulesTab";
import MultisigTab from "./Tabs/MultisigTab";
import ResourcesTab from "./Tabs/ResourcesTab";
import TokensTab from "./Tabs/TokensTab";
import TransactionsTab from "./Tabs/TransactionsTab";

const AnalyticsTab = lazy(() => import("./Tabs/AnalyticsTab"));

const TAB_VALUES: TabValue[] = ["transactions", "resources", "modules", "info"];

const TabComponents = Object.freeze({
  transactions: TransactionsTab,
  coins: CoinsTab,
  tokens: TokensTab,
  multisig: MultisigTab,
  resources: ResourcesTab,
  modules: ModulesTab,
  analytics: AnalyticsTab,
  info: InfoTab,
});

export type TabValue = keyof typeof TabComponents;

function getTabLabel(value: TabValue, t: (key: string) => string): string {
  switch (value) {
    case "transactions":
      return t("tabs.account.transactions");
    case "coins":
      return t("tabs.account.coins");
    case "tokens":
      return t("tabs.account.tokens");
    case "multisig":
      return t("tabs.account.multisig");
    case "resources":
      return t("tabs.account.resources");
    case "modules":
      return t("tabs.account.modules");
    case "analytics":
      return t("tabs.account.analytics");
    case "info":
      return t("tabs.account.info");
    default:
      return assertNever(value);
  }
}

function getTabIcon(value: TabValue) {
  switch (value) {
    case "transactions":
      return <WysiwygIcon fontSize="small" />;
    case "coins":
      return <MonetizationOnOutlinedIcon fontSize="small" />;
    case "tokens":
      return <AccountBalanceWalletOutlinedIcon fontSize="small" />;
    case "multisig":
      return <GroupIcon fontSize="small" />;
    case "resources":
      return <DynamicFeedIcon fontSize="small" />;
    case "modules":
      return <ExtensionIcon fontSize="small" />;
    case "analytics":
      return <BarChartOutlinedIcon fontSize="small" />;
    case "info":
      return <DescriptionOutlinedIcon fontSize="small" />;
    default:
      return assertNever(value);
  }
}

type TabPanelProps = {
  value: TabValue;
  address: string;
  accountData: Types.AccountData | undefined;
  objectData: Types.MoveResource | undefined;
  resourceData: Types.MoveResource[] | undefined;
  isObject: boolean;
  resourcesIsLoading: boolean;
  accountInfoPending?: boolean;
};

function ClientOnlyAnalyticsTab({
  address,
  accountData,
  objectData,
  resourceData,
  isObject,
}: {
  address: string;
  accountData: Types.AccountData | undefined;
  objectData: Types.MoveResource | undefined;
  resourceData: Types.MoveResource[] | undefined;
  isObject: boolean;
}): React.JSX.Element {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <AnalyticsTabSkeleton />;
  }

  return (
    <Suspense fallback={<AnalyticsTabSkeleton />}>
      <AnalyticsTab
        address={address}
        accountData={accountData}
        objectData={objectData}
        resourceData={resourceData}
        isObject={isObject}
      />
    </Suspense>
  );
}

function TabPanel({
  value,
  address,
  accountData,
  objectData,
  resourceData,
  isObject,
  resourcesIsLoading,
  accountInfoPending,
}: TabPanelProps): React.JSX.Element {
  if (value === "resources") {
    return (
      <ResourcesTab
        resourceData={resourceData}
        isLoading={resourcesIsLoading}
      />
    );
  }
  if (value === "analytics") {
    return (
      <ClientOnlyAnalyticsTab
        address={address}
        accountData={accountData}
        objectData={objectData}
        resourceData={resourceData}
        isObject={isObject}
      />
    );
  }
  const TabComponent = TabComponents[value];
  return (
    <TabComponent
      address={address}
      accountData={accountData}
      objectData={objectData}
      resourceData={resourceData}
      isObject={isObject}
      accountInfoPending={accountInfoPending}
    />
  );
}

type AccountTabsProps = {
  address: string;
  accountData?: Types.AccountData | undefined;
  objectData?: Types.MoveResource | undefined;
  resourceData?: Types.MoveResource[] | undefined;
  resourcesIsLoading?: boolean;
  tabValues?: TabValue[];
  isObject?: boolean;
  /** Override the current tab value */
  currentTab?: TabValue;
  /** Custom content to render instead of the default TabPanel */
  children?: React.ReactNode;
  /** Layout flags (object/multisig) are still loading */
  tabsPending?: boolean;
  /** Stateless account info (funds or sent transactions) is still loading */
  accountInfoPending?: boolean;
  /** Toggle for the Analytics tab; defaults to ACCOUNT_ANALYTICS_ENABLED */
  analyticsEnabled?: boolean;
};

function isTabValue(tab: string | undefined): tab is TabValue {
  return !!tab && tab in TabComponents;
}

export function resolveAccountTabsState({
  tabValues,
  currentTab,
  urlTab,
  analyticsEnabled = ACCOUNT_ANALYTICS_ENABLED,
}: {
  tabValues: TabValue[];
  currentTab?: TabValue;
  urlTab?: string;
  analyticsEnabled?: boolean;
}): {
  visibleTabValues: TabValue[];
  effectiveTab: TabValue;
} {
  const baseTabs = analyticsEnabled
    ? tabValues
    : tabValues.filter((tab) => tab !== "analytics");
  const fallbackTab = baseTabs[0] ?? TAB_VALUES[0];
  const resolvedCurrentTab =
    currentTab !== undefined
      ? !analyticsEnabled && currentTab === "analytics"
        ? fallbackTab
        : currentTab
      : undefined;
  const normalizedUrlTab =
    urlTab !== undefined
      ? rewriteAccountTab(urlTab, analyticsEnabled)
      : undefined;

  const visibleTabValues: TabValue[] = (() => {
    if (resolvedCurrentTab !== undefined) return baseTabs;
    if (isTabValue(normalizedUrlTab) && !baseTabs.includes(normalizedUrlTab)) {
      return baseTabs.length > 0
        ? [baseTabs[0], normalizedUrlTab, ...baseTabs.slice(1)]
        : [normalizedUrlTab];
    }
    return baseTabs;
  })();

  let effectiveTab: TabValue;
  if (resolvedCurrentTab !== undefined) {
    effectiveTab = resolvedCurrentTab;
  } else if (
    isTabValue(normalizedUrlTab) &&
    visibleTabValues.includes(normalizedUrlTab)
  ) {
    effectiveTab = normalizedUrlTab;
  } else {
    effectiveTab = visibleTabValues[0] ?? TAB_VALUES[0];
  }

  return {visibleTabValues, effectiveTab};
}

// TODO: create reusable Tabs for all pages
export default function AccountTabs({
  address,
  accountData,
  objectData,
  resourceData,
  resourcesIsLoading = false,
  isObject = false,
  tabValues = TAB_VALUES,
  currentTab,
  children,
  tabsPending = false,
  accountInfoPending = false,
  analyticsEnabled = ACCOUNT_ANALYTICS_ENABLED,
}: AccountTabsProps) {
  // Use path params for tab selection in TanStack Router
  const params = useParams({strict: false}) as {tab?: string};
  const navigate = useNavigate();
  const {t} = useTranslation();
  const urlTab = params?.tab;

  const {visibleTabValues, effectiveTab} = resolveAccountTabsState({
    tabValues,
    currentTab,
    urlTab,
    analyticsEnabled,
  });

  const handleChange = (_event: React.SyntheticEvent, newValue: TabValue) => {
    const basePath = accountPagePath(isObject);
    if (newValue === "modules") {
      // Navigate to path-based modules route
      navigate({
        to: `/${basePath}/${address}/modules/packages`,
        replace: true,
      });
    } else {
      navigate({
        to: `/${basePath}/$address/$tab`,
        params: {address, tab: newValue},
        replace: true,
      });
    }
  };

  const layoutDependentTab =
    effectiveTab === "info" ||
    effectiveTab === "multisig" ||
    effectiveTab === "resources";

  return (
    <Box sx={{width: "100%"}}>
      <Box>
        {tabsPending && visibleTabValues.length === 0 ? (
          <TabStripSkeleton />
        ) : (
          <StyledTabs value={effectiveTab} onChange={handleChange}>
            {visibleTabValues.map((value, i) => (
              <StyledTab
                key={value}
                value={value}
                icon={getTabIcon(value)}
                label={getTabLabel(value, t)}
                isFirst={i === 0}
                isLast={i === visibleTabValues.length - 1}
              />
            ))}
          </StyledTabs>
        )}
      </Box>
      <Box>
        {children ??
          (tabsPending && layoutDependentTab ? (
            effectiveTab === "resources" ? (
              <ResourcesListSkeleton />
            ) : (
              <ContentRowsSkeleton />
            )
          ) : (
            <TabPanel
              value={effectiveTab}
              address={address}
              accountData={accountData}
              objectData={objectData}
              resourceData={resourceData}
              isObject={isObject}
              resourcesIsLoading={resourcesIsLoading}
              accountInfoPending={accountInfoPending}
            />
          ))}
      </Box>
    </Box>
  );
}
