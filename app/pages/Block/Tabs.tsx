import type {Block} from "@aptos-labs/ts-sdk";
import BarChartOutlinedIcon from "@mui/icons-material/BarChartOutlined";
import WysiwygIcon from "@mui/icons-material/Wysiwyg";
import {Box} from "@mui/material";
import {useParams} from "@tanstack/react-router";
import type * as React from "react";
import StyledTab from "../../components/StyledTab";
import StyledTabs from "../../components/StyledTabs";
import {useTranslation} from "../../i18n";
import {useNavigate} from "../../routing";
import {assertNever} from "../../utils";
import OverviewTab from "./Tabs/OverviewTab";
import TransactionsTab from "./Tabs/TransactionsTab";

const TAB_VALUES: TabValue[] = ["overview", "transactions"];

const TabComponents = Object.freeze({
  overview: OverviewTab,
  transactions: TransactionsTab,
});

type TabValue = keyof typeof TabComponents;

function getTabLabel(value: TabValue, t: (key: string) => string): string {
  switch (value) {
    case "overview":
      return t("tabs.block.overview");
    case "transactions":
      return t("tabs.block.transactions");
    default:
      return assertNever(value);
  }
}

function getTabIcon(value: TabValue) {
  switch (value) {
    case "overview":
      return <BarChartOutlinedIcon fontSize="small" />;
    case "transactions":
      return <WysiwygIcon fontSize="small" />;
    default:
      return assertNever(value);
  }
}

type TabPanelProps = {
  value: TabValue;
  data: Block;
};

function TabPanel({value, data}: TabPanelProps) {
  const TabComponent = TabComponents[value];
  return <TabComponent data={data} />;
}

type AccountTabsProps = {
  data: Block;
  tabValues?: TabValue[];
};

export default function BlockTabs({
  data,
  tabValues = TAB_VALUES,
}: AccountTabsProps) {
  const params = useParams({strict: false}) as {height?: string; tab?: string};
  const height = params?.height;
  const tab = params?.tab;
  const navigate = useNavigate();
  const {t} = useTranslation();
  const value: TabValue =
    tab && tabValues.includes(tab as TabValue)
      ? (tab as TabValue)
      : tabValues[0];

  const handleChange = (_event: React.SyntheticEvent, newValue: TabValue) => {
    navigate({
      to: "/block/$height/$tab",
      params: {height: height ?? "", tab: newValue},
      replace: true,
    });
  };

  return (
    <Box sx={{width: "100%"}}>
      <Box>
        <StyledTabs value={value} onChange={handleChange}>
          {tabValues.map((value, i) => (
            <StyledTab
              key={value}
              value={value}
              icon={getTabIcon(value)}
              label={getTabLabel(value, t)}
              isFirst={i === 0}
              isLast={i === tabValues.length - 1}
            />
          ))}
        </StyledTabs>
      </Box>
      <Box>
        <TabPanel value={value} data={data} />
      </Box>
    </Box>
  );
}
