import {Typography, type TypographyProps, useTheme} from "@mui/material";
import type * as React from "react";

interface TooltipTypography extends TypographyProps {
  children?: React.ReactNode;
}

export default function TooltipTypography({
  children,
  ...props
}: TooltipTypography) {
  const theme = useTheme();
  return (
    <Typography sx={{fontFamily: theme.typography.fontFamily}} {...props}>
      {children}
    </Typography>
  );
}
