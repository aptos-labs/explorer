import {Box, type BoxProps, useTheme} from "@mui/material";
import {
  getSurfaceSx,
  type SurfacePadding,
  type SurfaceVariant,
  surfacePadding,
} from "../../themes/tokens";

export interface SurfaceProps extends BoxProps {
  variant?: SurfaceVariant;
  padding?: SurfacePadding;
}

/**
 * Architectural flat container primitive with crisp 1px hairline borders
 * and standardized radii/padding from `app/themes/tokens.ts`.
 */
export default function Surface({
  variant = "default",
  padding = "md",
  sx,
  children,
  ...rest
}: SurfaceProps) {
  const theme = useTheme();
  const baseSx = {
    ...getSurfaceSx(theme, variant),
    p: surfacePadding[padding],
  };

  return (
    <Box
      {...rest}
      sx={Array.isArray(sx) ? [baseSx, ...sx] : sx ? [baseSx, sx] : baseSx}
    >
      {children}
    </Box>
  );
}
