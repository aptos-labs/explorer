import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {IconButton, Stack, Typography, useTheme} from "@mui/material";
import type React from "react";
import {CardWithStyle} from "../../../components/Card";
import StyledTooltip from "../../../components/StyledTooltip";
import {tabularNums} from "../../../themes/tokens";

function Data({children}: {children: React.ReactNode}) {
  return (
    <Typography
      sx={{
        ...tabularNums,
        fontSize: 20,
        fontWeight: 600,
      }}
    >
      {children}
    </Typography>
  );
}

function SubLabel({children}: {children: React.ReactNode}) {
  const theme = useTheme();
  return (
    <Typography
      color={theme.palette.text.secondary}
      sx={{
        fontSize: 10,
      }}
    >
      {children}
    </Typography>
  );
}

function MetricCardComponent({
  children,
  label,
  tooltip,
}: {
  children: React.ReactNode;
  label: string;
  tooltip: NonNullable<React.ReactNode>;
}) {
  const theme = useTheme();
  return (
    <CardWithStyle sx={{height: 120}}>
      <Stack spacing={2}>
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
          }}
        >
          <Typography
            sx={{
              fontSize: 12,
            }}
          >
            {label}
          </Typography>
          <StyledTooltip title={tooltip} placement="top">
            <IconButton
              size="small"
              aria-label={label}
              sx={{p: 0.25, color: theme.palette.text.secondary}}
            >
              <InfoOutlinedIcon sx={{fontSize: 15}} />
            </IconButton>
          </StyledTooltip>
        </Stack>
        {children}
      </Stack>
    </CardWithStyle>
  );
}

type MetricCardProps = {
  data: string;
  label: string;
  tooltip: NonNullable<React.ReactNode>;
};

export default function MetricCard({data, label, tooltip}: MetricCardProps) {
  return (
    <MetricCardComponent label={label} tooltip={tooltip}>
      <Data>{data}</Data>
    </MetricCardComponent>
  );
}

type DoubleMetricCardProps = {
  data1: string;
  data2: string;
  label1: string;
  label2: string;
  cardLabel: string;
  tooltip: NonNullable<React.ReactNode>;
};

export function DoubleMetricCard({
  data1,
  data2,
  label1,
  label2,
  cardLabel,
  tooltip,
}: DoubleMetricCardProps) {
  return (
    <MetricCardComponent label={cardLabel} tooltip={tooltip}>
      <Stack
        direction="row"
        sx={{
          width: "100%",
        }}
      >
        <Stack
          sx={{
            width: "50%",
          }}
        >
          <Data>{data1}</Data>
          <SubLabel>{label1}</SubLabel>
        </Stack>
        <Stack
          sx={{
            width: "50%",
          }}
        >
          <Data>{data2}</Data>
          <SubLabel>{label2}</SubLabel>
        </Stack>
      </Stack>
    </MetricCardComponent>
  );
}
