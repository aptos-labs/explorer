import {Box} from "@mui/material";
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  type TooltipItem,
} from "chart.js";
import {Line} from "react-chartjs-2";
import {useTranslation} from "../../../i18n";
import {BACKGROUND_COLOR, COLOR, HIGHLIGHT_COLOR} from "../constants";
import {numberFormatter} from "../utils";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend,
);

type LineChartProps = {
  labels: string[];
  dataset: number[];
  fill?: boolean;
  tooltipsLabelFunc?: (context: TooltipItem<"line">) => string;
  decimals?: number;
};

export default function LineChart({
  labels,
  dataset,
  fill,
  tooltipsLabelFunc,
  decimals,
}: LineChartProps) {
  const {locale} = useTranslation();
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      intersect: false,
    },
    plugins: {
      title: {
        display: false,
      },
      legend: {
        display: false,
      },
      tooltip: {
        usePointStyle: true,
        callbacks: {
          label: tooltipsLabelFunc,
        },
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          autoSkip: true,
          maxTicksLimit: 4,
          maxRotation: 0,
        },
      },
      y: {
        ticks: {
          callback: (value: string | number) =>
            numberFormatter(
              typeof value === "string" ? parseFloat(value) : value,
              decimals ?? 0,
              locale,
            ),
          autoSkip: true,
          maxTicksLimit: 3,
        },
        grid: {
          display: false,
        },
      },
    },
    elements: {
      point: {
        pointStyle: "circle",
        pointBackgroundColor: HIGHLIGHT_COLOR,
        borderWidth: 0,
        radius: 3,
        hoverRadius: 4,
      },
    },
  };

  const data = {
    labels,
    datasets: [
      {
        label: "",
        fill: fill,
        data: dataset,
        borderColor: COLOR,
        backgroundColor: BACKGROUND_COLOR,
        tension: 0.4,
      },
    ],
  };

  return (
    <Box sx={{position: "relative", height: {xs: 180, sm: 200}, width: "100%"}}>
      <Line options={options} data={data} />
    </Box>
  );
}
