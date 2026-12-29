import {Tab, type TabProps, useTheme} from "@mui/material";
import {getSubtleSurfaceBg, radii} from "../themes/tokens";

interface StyledTabProps extends TabProps {
  isFirst: boolean;
  isLast: boolean;
  secondary?: boolean; // some page has multiple levels of tabs, the style would be different.
}

export default function StyledTab({
  isFirst,
  isLast,
  secondary,
  label,
  ...props
}: StyledTabProps) {
  const theme = useTheme();

  const selectedBg =
    secondary || theme.palette.mode === "light"
      ? getSubtleSurfaceBg(theme.palette.mode)
      : theme.palette.background.paper;

  return (
    <Tab
      sx={{
        minHeight: {xs: 40, md: 46},
        textTransform: "none",
        fontSize: {xs: "0.85rem", md: "0.9rem"},
        fontWeight: 500,
        paddingX: {xs: 1.5, md: 2.25},
        paddingY: {xs: 0.75, md: 1},
        color: theme.palette.text.secondary,
        minWidth: {xs: "auto", md: 112},
        whiteSpace: "nowrap",
        transition:
          "background-color 150ms ease, color 150ms ease, border-color 150ms ease",
        "&:hover": {
          color: theme.palette.text.primary,
          backgroundColor: theme.palette.action.hover,
        },
        "&.Mui-selected": {
          color: theme.palette.text.primary,
          fontWeight: 500,
          backgroundColor: selectedBg,
          boxShadow: `inset 0 -2px 0 0 ${theme.palette.primary.main}`,
        },
        borderStartStartRadius: isFirst ? `${radii.sm}px` : 0,
        borderEndStartRadius: isFirst ? `${radii.sm}px` : 0,
        borderStartEndRadius: isLast ? `${radii.sm}px` : 0,
        borderEndEndRadius: isLast ? `${radii.sm}px` : 0,
        border: `1px solid ${theme.palette.divider}`,
        borderInlineStartWidth: isFirst ? "1px" : 0,
        flexGrow: 0,
        "& .MuiTab-iconWrapper": {
          marginInlineEnd: {xs: 0.75, md: 1},
          marginRight: 0,
        },
      }}
      iconPosition="start"
      disableRipple
      label={label}
      {...props}
    />
  );
}
