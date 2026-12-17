import {Tabs, type TabsProps, useMediaQuery, useTheme} from "@mui/material";
import type React from "react";
import {radii} from "../themes/tokens";

interface StyledTabsProps extends TabsProps {
  children: React.ReactNode;
}

export default function StyledTabs({children, ...props}: StyledTabsProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  return (
    <Tabs
      variant="scrollable"
      scrollButtons={isMobile ? true : "auto"}
      allowScrollButtonsMobile
      sx={{
        minHeight: {xs: 40, md: 46},
        "& .MuiTabs-indicator": {
          display: "none",
        },
        // Show scroll buttons on mobile for better discoverability
        "& .MuiTabs-scrollButtons": {
          opacity: 1,
          borderRadius: `${radii.sm}px`,
          "&.Mui-disabled": {
            opacity: 0.3,
          },
        },
        // Improve scroll button visibility on mobile
        "& .MuiTabScrollButton-root": {
          width: {xs: 32, md: 36},
          color: theme.palette.text.secondary,
          "&:hover": {
            backgroundColor: theme.palette.action.hover,
          },
        },
        // Ensure proper alignment for mobile tabs container
        "& .MuiTabs-flexContainer": {
          gap: 0,
        },
      }}
      {...props}
    >
      {children}
    </Tabs>
  );
}
