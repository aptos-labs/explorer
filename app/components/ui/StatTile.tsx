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
import {tabularNums} from "../../themes/tokens";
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
      <Stack
        direction="row"
        spacing={0.5}
        sx={{alignItems: "center", justifyContent: "space-between", mb: 0.5}}
      >
        <Typography
          variant="caption"
          sx={{
            display: "block",
            color: "text.secondary",
            fontWeight: 500,
            letterSpacing: "0.02em",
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
      {value === null ? (
        <Skeleton variant="text" width="70%" height={28} />
      ) : (
        <Typography
          variant="h6"
          component="div"
          sx={{
            ...tabularNums,
            fontWeight: 600,
            fontSize: {xs: "1.05rem", sm: "1.15rem"},
            lineHeight: 1.3,
          }}
        >
          {value}
        </Typography>
      )}
    </>
  );

  if (to) {
    return (
      <Surface
        variant="interactive"
        padding="none"
        sx={{px: 2.25, py: 1.75, height: "100%"}}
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
    <Surface padding="none" sx={{px: 2.25, py: 1.75, height: "100%"}}>
      {content}
    </Surface>
  );
}
