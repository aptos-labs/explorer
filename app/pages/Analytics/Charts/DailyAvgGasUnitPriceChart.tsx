import type {TooltipItem} from "chart.js";
import type {DailyAvgGasData} from "../../../api/hooks/useGetAnalyticsData";
import {CardOutline} from "../../../components/Card";
import {useTranslation} from "../../../i18n";
import type {ChartRangeDays} from "../Components/ChartRangeDaysSelect";
import ChartTitle from "../Components/ChartTitle";
import LineChart from "../Components/LineChart";
import {getLabels} from "../utils";

export function getDataset(data: DailyAvgGasData[], days: number): number[] {
  return data
    .slice(-days)
    .map((dailyData) => Number(dailyData.avg_gas_unit_price));
}

type DailyAvgGasUnitPriceChartProps = {
  data: DailyAvgGasData[];
  days: ChartRangeDays;
};

export default function DailyAvgGasUnitPriceChart({
  data,
  days,
}: DailyAvgGasUnitPriceChartProps) {
  const {locale, t, formatNumber} = useTranslation();
  const labels = getLabels(data, days, locale);
  const dataset = getDataset(data, days);

  return (
    <CardOutline>
      <ChartTitle
        labelKey="analytics.avgGasUnitPrice"
        tooltipKey="analytics.avgGasUnitPriceTip"
      />
      <LineChart
        labels={labels}
        dataset={dataset}
        fill
        tooltipsLabelFunc={(context: TooltipItem<"line">) => {
          const yValue = context.parsed.y;
          if (yValue === null || yValue === undefined) {
            return t("common.na");
          }
          const priceInAPT = formatNumber(yValue / 1e8, {
            maximumFractionDigits: 8,
          });
          return `${priceInAPT} APT`;
        }}
      />
    </CardOutline>
  );
}
