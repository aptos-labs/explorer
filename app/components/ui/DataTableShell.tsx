import {Box, type BoxProps, useTheme} from "@mui/material";
import {getSubtleSurfaceBg, monoKicker, radii} from "../../themes/tokens";
import Surface from "./Surface";

export interface DataTableShellProps extends BoxProps {
  /** Optional toolbar rendered above the table inside the shell. */
  toolbar?: React.ReactNode;
  /** Optional footer / pagination rendered below the table. */
  footer?: React.ReactNode;
}

/**
 * Architectural flat container for data tables: 1px hairline border,
 * horizontal overflow scroll wrapper, subtle table header band, and
 * consistent row dividers.
 */
export default function DataTableShell({
  toolbar,
  footer,
  children,
  sx,
  ...rest
}: DataTableShellProps) {
  const theme = useTheme();
  const headerBg = getSubtleSurfaceBg(theme.palette.mode);

  const shellSx = {
    overflow: "hidden",
    "& table": {
      borderCollapse: "collapse",
      borderSpacing: 0,
    },
    "& thead": {
      backgroundColor: headerBg,
      borderBottom: `1px solid ${theme.palette.divider}`,
    },
    "& thead th": {
      ...monoKicker,
      paddingTop: "0.75rem",
      paddingBottom: "0.75rem",
      paddingLeft: "0.75rem",
      paddingRight: "0.75rem",
      color: theme.palette.text.secondary,
      borderRadius: "0 !important",
    },
    "& tbody::before": {
      display: "none",
      height: 0,
    },
    "& tbody tr": {
      backgroundColor: "transparent",
      borderBottom: `1px solid ${theme.palette.divider}`,
      transition: "background-color 120ms ease",
      "&:last-of-type": {
        borderBottom: "none",
      },
      "&:hover": {
        backgroundColor: theme.palette.action.hover,
      },
    },
    "& tbody td": {
      borderRadius: "0 !important",
      paddingTop: "0.75rem",
      paddingBottom: "0.75rem",
      paddingLeft: "0.75rem",
      paddingRight: "0.75rem",
    },
  };

  return (
    <Surface
      padding="none"
      {...rest}
      sx={Array.isArray(sx) ? [shellSx, ...sx] : sx ? [shellSx, sx] : shellSx}
    >
      {toolbar && (
        <Box
          sx={{
            px: 2,
            py: 1.5,
            borderBottom: `1px solid ${theme.palette.divider}`,
          }}
        >
          {toolbar}
        </Box>
      )}
      <Box
        sx={{
          width: "100%",
          overflowX: "auto",
          borderRadius: `${radii.md}px`,
        }}
      >
        {children}
      </Box>
      {footer && (
        <Box
          sx={{
            px: 2,
            py: 1.5,
            borderTop: `1px solid ${theme.palette.divider}`,
          }}
        >
          {footer}
        </Box>
      )}
    </Surface>
  );
}
