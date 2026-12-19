import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {
  Box,
  IconButton,
  Skeleton,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import type React from "react";
import {Link} from "../../routing";
import {monoKicker, tabularNums} from "../../themes/tokens";
import StyledTooltip from "../StyledTooltip";
import Surface from "./Surface";

export interface StatTileProps {
  label: string;
  value: React.ReactNode | null;
  to?: string;
  tooltip?: NonNullable<React.ReactNode>;
}

/**
 * Compact KPI metric tile using IBM Plex Mono tabular numerals and flat
 * architectural surface borders. Renders as an interactive link tile when `to`
 * is provided.
 */
export default function StatTile({label, value, to, tooltip}: StatTileProps) {
  const theme = useTheme();

  const content = (
    <>
      {value === null ? (
        <Skeleton variant="text" width="75%" height={34} />
      ) : (
        <Typography
          variant="h5"
          component="div"
          sx={{
            ...tabularNums,
            fontWeight: 400,
            fontSize: {xs: "1.15rem", sm: "1.35rem"},
            letterSpacing: "-0.02em",
            lineHeight: 1.25,
            mb: 0.75,
          }}
        >
          {value}
        </Typography>
      )}
      <Stack
        direction="row"
        spacing={0.5}
        sx={{alignItems: "center", justifyContent: "space-between"}}
      >
        <Typography
          variant="caption"
          sx={{
            ...monoKicker,
            display: "block",
            color: "text.secondary",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {label}
        </Typography>
        {tooltip != null && (
          <StyledTooltip title={tooltip} placement="top">
            <IconButton
              size="small"
              aria-label={label}
              onClick={(e) => {
                if (to) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              sx={{p: 0.25, color: theme.palette.text.secondary}}
            >
              <InfoOutlinedIcon sx={{fontSize: 15}} />
            </IconButton>
          </StyledTooltip>
        )}
      </Stack>
    </>
  );

  if (to) {
    return (
      <Surface
        variant="interactive"
        padding="none"
        sx={{px: 2.25, py: 2, height: "100%"}}
      >
        <Box
          component={Link}
          to={to}
          sx={{
            display: "block",
            textDecoration: "none",
            color: "inherit",
            height: "100%",
          }}
        >
          {content}
        </Box>
      </Surface>
    );
  }

  return (
    <Surface padding="none" sx={{px: 2.25, py: 2, height: "100%"}}>
      {content}
    </Surface>
  );
}
