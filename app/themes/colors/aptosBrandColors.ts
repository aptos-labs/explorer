import {alpha, type PaletteMode} from "@mui/material";

/**
 * Aptos Brand Colors
 * Official brand colors from aptosnetwork.com brand guidelines
 */

// Base Brand Colors
export const brandColors = {
  mint: "#DAF6D4",
  babyBlue: "#BADBEE",
  coral: "#FE805C",
  black: "#0F0E0B",
  ink: "#171612",
  coal: "#21201C",
  graphite: "#2F2D28",
  tan: "#9D937C",
  sand: "#CCC5A3",
  creme: "#EFECCA",
  white: "#F9F9F0",
} as const;

/**
 * Light-mode surfaces: crisp traditional white canvas and cards (`#FFFFFF`)
 * paired with clean neutral off-white/gray inset surfaces (`#F4F5F7`) so
 * tables, headers, and framed controls read cleanly without warm tinting.
 */
export const lightSurfaces = {
  /** Page / app background */
  canvas: "#FFFFFF",
  /** Cards, panels, modals */
  raised: "#FFFFFF",
  /** Subtle inset surfaces, filled inputs, framed controls, and table header bands at rest */
  field: "#F4F5F7",
  /** Filled inputs and subtle surfaces on hover */
  fieldHover: "#E8EAEE",
} as const;

const lightBorders = {
  /** Strong dividers and interactive outlines on white and neutral-gray surfaces */
  main: "#BFC6D0",
  subtle: "#DCE0E6",
} as const;

const darkBorders = {
  /** Strong dividers and interactive outlines on obsidian surfaces */
  main: alpha(brandColors.white, 0.26),
  subtle: alpha(brandColors.white, 0.14),
} as const;

/**
 * WCAG 2.1 AA text contrast (≥4.5:1) on light surfaces ({@link lightSurfaces.canvas},
 * {@link lightSurfaces.raised}, {@link lightSurfaces.field}) or {@link brandColors.black}
 * / {@link brandColors.ink} (dark). Pure brand mint/babyBlue/coral are kept above for
 * fills and dark mode; these tokens tune foreground / light-mode UI hues for readability.
 */
const a11y = {
  light: {
    /** Crisp neutral charcoal ink on white & light-gray surfaces */
    primaryText: "#111827",
    /** Petrol blue for links, primary actions, and info */
    interactiveBlue: "#1F5478",
    interactiveBlueHover: "#163F5B",
    /** Deep emerald for success text and positive indicators */
    successGreen: "#165928",
    /** Error text on light bg — brand coral stays for fills / dark mode */
    errorText: "#B84722",
    /** Warning text (distinct from error on light surfaces) */
    warningText: "#9A4D12",
    /** Secondary neutral slate-gray ink on white & light-gray surfaces */
    secondaryText: "#4B5563",
    /** Muted / disabled neutral gray copy on white & light-gray surfaces (≥4.5:1) */
    disabledText: "#616875",
    /** JSON keys on white paper */
    jsonKey: "#A84318",
    /** Null / brackets in JSON on tinted code panels */
    codeMutedBlue: "#3E5D73",
  },
  dark: {
    /** Secondary warm ivory-stone copy with clear hierarchy below #F9F9F0 */
    secondaryText: "#C8C2B0",
    /** Muted / disabled tan on near-black / ink (≥4.5:1) */
    disabledText: brandColors.tan,
    codeMutedBlue: "#7BA3B8",
  },
} as const;

/**
 * Semantic color mappings for light and dark modes
 */
export const getSemanticColors = (mode: PaletteMode) => {
  const isDark = mode === "dark";

  return {
    // Primary colors for interactive elements
    primary: isDark ? brandColors.babyBlue : a11y.light.interactiveBlue,
    secondary: isDark ? brandColors.mint : a11y.light.successGreen,

    // Background colors
    background: {
      default: isDark ? brandColors.black : lightSurfaces.canvas,
      paper: isDark ? brandColors.ink : lightSurfaces.raised,
      elevated: isDark ? brandColors.coal : lightSurfaces.raised,
    },

    // Text colors
    text: {
      primary: isDark ? brandColors.white : a11y.light.primaryText,
      secondary: isDark ? a11y.dark.secondaryText : a11y.light.secondaryText,
      disabled: isDark ? a11y.dark.disabledText : a11y.light.disabledText,
    },

    // Border and line colors — neutral gray hairlines in light mode, translucent warm hairlines in dark mode
    border: {
      main: isDark ? darkBorders.main : lightBorders.main,
      light: isDark ? darkBorders.subtle : lightBorders.subtle,
      dark: isDark ? brandColors.ink : "#374151",
    },

    // Status colors — light-mode text uses a11y reds/greens; fills still use brand elsewhere
    status: {
      success: isDark ? brandColors.mint : a11y.light.successGreen,
      error: isDark ? brandColors.coral : a11y.light.errorText,
      warning: isDark ? brandColors.coral : a11y.light.warningText,
      info: isDark ? brandColors.babyBlue : a11y.light.interactiveBlue,
    },

    // Link colors
    link: {
      main: isDark ? brandColors.babyBlue : a11y.light.interactiveBlue,
      hover: isDark ? brandColors.mint : a11y.light.interactiveBlueHover,
    },

    // Code block colors - ensure good contrast in both modes
    codeBlock: {
      background: alpha(brandColors.babyBlue, 0.1),
      backgroundHover: alpha(brandColors.babyBlue, 0.2),
      // Use brand colors for RGB backgrounds - darker for dark mode, lighter for light mode
      backgroundRgb: isDark
        ? alpha(brandColors.babyBlue, 0.15)
        : alpha(brandColors.babyBlue, 0.08),
      text: isDark ? brandColors.babyBlue : a11y.light.interactiveBlue,
      // Solid muted blue — semi-transparent primary failed (~2.1:1) on light code panels
      textSecondary: isDark
        ? a11y.dark.codeMutedBlue
        : a11y.light.codeMutedBlue,
    },

    // JSON viewer colors - for JsonViewCard component
    jsonView: {
      key: isDark ? "#FF9676" : a11y.light.jsonKey,
    },
  };
};

/**
 * Get theme-aware colors based on mode.
 *
 * This is a stable public alias for {@link getSemanticColors}, kept to avoid
 * breaking existing callers and to provide a semantically clear entry point
 * for theme color retrieval.
 */
export const getThemeColors = getSemanticColors;

/**
 * Status colors for staking operations
 * Uses brand colors with appropriate contrast for light/dark modes
 */
export const getStakingStatusColors = (mode: PaletteMode) => {
  const isDark = mode === "dark";
  const semanticColors = getSemanticColors(mode);

  return {
    staked: {
      text: semanticColors.link.main,
      background: alpha(semanticColors.link.main, 0.1),
    },
    withdrawPending: {
      text: semanticColors.status.warning,
      background: alpha(semanticColors.status.warning, isDark ? 0.1 : 0.2),
    },
    withdrawReady: {
      text: semanticColors.status.success,
      background: alpha(semanticColors.status.success, 0.1),
    },
  };
};

/**
 * Validator status colors
 * Uses brand colors for consistency
 */
export const getValidatorStatusColors = (mode: PaletteMode = "light") => {
  const semanticColors = getSemanticColors(mode);

  return {
    pendingActive: {
      text: semanticColors.status.info,
      background: alpha(semanticColors.status.info, 0.1),
    },
    active: {
      text: semanticColors.status.success,
      background: alpha(semanticColors.status.success, 0.1),
    },
    pendingInactive: {
      text: semanticColors.status.warning,
      background: alpha(semanticColors.status.warning, 0.1),
    },
    inactive: {
      text: semanticColors.status.error,
      background: alpha(semanticColors.status.error, 0.1),
    },
  };
};

/**
 * Chart/Analytics colors
 */
export const getChartColors = (mode: PaletteMode) => {
  const isDark = mode === "dark";
  return {
    primary: isDark
      ? alpha(brandColors.babyBlue, 0.6)
      : alpha(brandColors.babyBlue, 0.6),
    background: isDark
      ? alpha(brandColors.babyBlue, 0.4)
      : alpha(brandColors.babyBlue, 0.4),
    highlight: brandColors.babyBlue,
  };
};
