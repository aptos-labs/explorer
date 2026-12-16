import {Tab, type TabProps, useTheme} from "@mui/material";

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

  let backgroundColor: string;
  if (!secondary) {
    backgroundColor = theme.palette.background.paper;
  } else {
    backgroundColor =
      theme.palette.mode === "dark"
        ? theme.palette.neutralShade.lighter
        : theme.palette.neutralShade.darker;
  }

  return (
    <Tab
      sx={{
        minHeight: {xs: 44, md: 52},
        textTransform: "none",
        fontSize: {xs: "0.875rem", md: "0.9375rem"},
        fontWeight: 500,
        paddingX: {xs: 1.5, md: 2.5},
        paddingY: {xs: 1, md: 1.25},
        color: theme.palette.text.secondary,
        minWidth: {xs: "auto", md: 120},
        whiteSpace: "nowrap",
        "&.Mui-selected": {
          color: theme.palette.text.primary,
          fontWeight: 600,
          backgroundColor: backgroundColor,
        },
        borderTopLeftRadius: isFirst ? "12px" : 0,
        borderBottomLeftRadius: isFirst ? "12px" : 0,
        borderTopRightRadius: isLast ? "12px" : 0,
        borderBottomRightRadius: isLast ? "12px" : 0,
        border: 1,
        borderColor: backgroundColor,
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
