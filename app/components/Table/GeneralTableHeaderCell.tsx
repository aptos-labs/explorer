import SouthIcon from "@mui/icons-material/South";
import type {SxProps} from "@mui/material";
import {
  Stack,
  TableCell,
  TableSortLabel,
  Typography,
  useTheme,
} from "@mui/material";
import type {Theme} from "@mui/material/styles";
import type React from "react";
import {type TranslateVars, useTranslation} from "../../i18n";

interface GeneralTableHeaderCellProps {
  header?: React.ReactNode;
  headerKey?: string;
  headerVars?: TranslateVars;
  textAlignRight?: boolean;
  sx?: SxProps<Theme>;
  tooltip?: React.ReactNode;
  sortable?: boolean;
  direction?: "desc" | "asc";
  selectAndSetDirection?: (dir: "desc" | "asc") => void;
  isTableTooltip?: boolean;
}

export default function GeneralTableHeaderCell({
  header,
  headerKey,
  headerVars,
  textAlignRight,
  sx = [],
  tooltip,
  sortable,
  direction,
  selectAndSetDirection,
  isTableTooltip = true,
}: GeneralTableHeaderCellProps) {
  const theme = useTheme();
  const {t} = useTranslation();
  const displayHeader = headerKey ? t(headerKey, headerVars) : header;
  const tableCellBackgroundColor = "transparent";
  const tableCellTextColor = theme.palette.text.secondary;

  const toggleDirection = () => {
    if (selectAndSetDirection === undefined) {
      return;
    }
    selectAndSetDirection(direction === "desc" ? "asc" : "desc");
  };

  const headerTextComponent = (
    <Typography
      variant="subtitle1"
      sx={{
        fontSize: "0.78rem",
        fontWeight: 600,
        letterSpacing: "0.03em",
        textTransform: "uppercase",
        lineHeight: "inherit",
      }}
    >
      {displayHeader}
    </Typography>
  );

  const headerSortLabel = sortable ? (
    <TableSortLabel
      active={direction !== undefined}
      direction={direction === undefined ? "desc" : direction}
      onClick={toggleDirection}
      IconComponent={SouthIcon}
      sx={{
        "&.MuiTableSortLabel-root .MuiTableSortLabel-icon": {
          marginLeft: 0,
          marginRight: 0.5,
          color: theme.palette.primary.main,
        },
        flexDirection: "row-reverse",
      }}
    >
      {headerTextComponent}
    </TableSortLabel>
  ) : (
    headerTextComponent
  );

  const headerContent = tooltip ? (
    <Stack
      direction="row"
      spacing={isTableTooltip ? 0.2 : 1}
      sx={{
        justifyContent: textAlignRight ? "flex-end" : "flex-start",
        alignItems: "center",
      }}
    >
      {headerSortLabel}
      {tooltip}
    </Stack>
  ) : (
    headerSortLabel
  );

  return (
    <TableCell
      sx={[
        {
          paddingLeft: tooltip ? 0.5 : 1.5,
          paddingRight: 1.5,
          textAlign: textAlignRight ? "right" : "left",
          background: `${tableCellBackgroundColor}`,
          color: `${tableCellTextColor}`,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {headerContent}
    </TableCell>
  );
}
