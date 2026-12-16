import {Box} from "@mui/material";
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Title,
  Tooltip,
} from "chart.js";
import {Bar} from "react-chartjs-2";
import {useTranslation} from "../../../i18n";
import {BACKGROUND_COLOR} from "../constants";
import {numberFormatter} from "../utils";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
);

type BarChartProps = {
  labels: string[];
  dataset: number[];
};

export default function BarChart({labels, dataset}: BarChartProps) {
  const {locale} = useTranslation();
  const options = {
    fill: false,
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
        labelPointStyle: {
          pointStyle: "circle",
          rotation: 0,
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
              0,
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
  };

  const data = {
    labels,
    datasets: [
      {
        label: "",
        data: dataset,
        backgroundColor: BACKGROUND_COLOR,
      },
    ],
  };

  return (
    <Box sx={{position: "relative", height: {xs: 180, sm: 200}, width: "100%"}}>
      <Bar options={options} data={data} />
    </Box>
  );
}
