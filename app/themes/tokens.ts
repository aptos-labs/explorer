import type {PaletteMode} from "@mui/material";
import {alpha, type Theme} from "@mui/material/styles";
import {
  brandColors,
  getSemanticColors,
  lightSurfaces,
} from "./colors/aptosBrandColors";
import {fontFamilyMono} from "./typography";

/**
 * Architectural Aptos Explorer design tokens.
 *
 * All UI primitives under `app/components/ui/` and refreshed screens should
 * consume these tokens rather than hardcoding radii, border colors, or
 * tabular-data font styles.
 */
export const radii = {
  /** Inline code, micro indicators (4px). */
  xs: 4,
  /** Buttons, inputs, chips, menu items (6px). */
  sm: 6,
  /** Cards, surfaces, tables, dialogs, popovers (8px). */
  md: 8,
  /** Full pill shape for status badges, hash pills, network pill. */
  pill: 9999,
} as const;

export const surfacePadding = {
  none: 0,
  sm: 1.5,
  md: 2.5,
  lg: 3.5,
} as const;

export type SurfacePadding = keyof typeof surfacePadding;
export type SurfaceVariant = "default" | "subtle" | "interactive";
export type BadgeTone = "success" | "error" | "warning" | "info" | "neutral";

/**
 * Shared style snippet for numeric / on-chain values (versions, heights,
 * gas, balances, TPS, timestamps) so columns align vertically.
 */
export const tabularNums = {
  fontFamily: fontFamilyMono,
  fontVariantNumeric: "tabular-nums",
} as const;

/**
 * Subtle surface background color for inset panels, table header bands,
 * and nested sections.
 */
export function getSubtleSurfaceBg(mode: PaletteMode): string {
  return mode === "dark" ? brandColors.ink : lightSurfaces.field;
}

/**
 * Flat architectural surface styles: 1px hairline borders, zero drop-shadow
 * glow, crisp hover border shift on interactive variants.
 */
export function getSurfaceSx(theme: Theme, variant: SurfaceVariant) {
  const base = {
    borderRadius: `${radii.md}px`,
    border: `1px solid ${theme.palette.divider}`,
    boxShadow: "none",
    backgroundImage: "none",
  };

  if (variant === "subtle") {
    return {
      ...base,
      backgroundColor: getSubtleSurfaceBg(theme.palette.mode),
    };
  }

  if (variant === "interactive") {
    return {
      ...base,
      backgroundColor: theme.palette.background.paper,
      transition: "border-color 150ms ease, background-color 150ms ease",
      "&:hover": {
        borderColor: theme.palette.primary.main,
        backgroundColor: theme.palette.action.hover,
      },
    };
  }

  return {
    ...base,
    backgroundColor: theme.palette.background.paper,
  };
}

/**
 * Semantic foreground, background, and border colors for `StatusBadge`.
 * Grounded in WCAG-tested `aptosBrandColors` tokens.
 */
export function getBadgeToneColors(theme: Theme, tone: BadgeTone) {
  const semantic = getSemanticColors(theme.palette.mode);
  const bgOpacity = theme.palette.mode === "dark" ? 0.14 : 0.1;

  switch (tone) {
    case "success":
      return {
        color: semantic.status.success,
        backgroundColor: alpha(semantic.status.success, bgOpacity),
        borderColor: alpha(semantic.status.success, 0.28),
      };
    case "error":
      return {
        color: semantic.status.error,
        backgroundColor: alpha(semantic.status.error, bgOpacity),
        borderColor: alpha(semantic.status.error, 0.28),
      };
    case "warning":
      return {
        color: semantic.status.warning,
        backgroundColor: alpha(semantic.status.warning, bgOpacity),
        borderColor: alpha(semantic.status.warning, 0.28),
      };
    case "info":
      return {
        color: semantic.status.info,
        backgroundColor: alpha(semantic.status.info, bgOpacity),
        borderColor: alpha(semantic.status.info, 0.28),
      };
    case "neutral":
      return {
        color: theme.palette.text.secondary,
        backgroundColor: getSubtleSurfaceBg(theme.palette.mode),
        borderColor: theme.palette.divider,
      };
  }
}
