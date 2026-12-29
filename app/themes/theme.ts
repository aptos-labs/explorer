import {alpha, type PaletteMode} from "@mui/material";
import type {ThemeOptions} from "@mui/material/styles";
import type React from "react";
import {
  brandColors,
  getSemanticColors,
  lightSurfaces,
} from "./colors/aptosBrandColors";
import {radii} from "./tokens";
import {fontFamilyMono, fontFamilySans, fontFamilySerif} from "./typography";

// Button variants
declare module "@mui/material/Button" {
  interface ButtonPropsVariantOverrides {
    nav: true;
    primary: true;
  }
}

// Divider variant - dotted
declare module "@mui/material/Divider" {
  interface DividerPropsVariantOverrides {
    dotted: true;
  }
}

declare module "@mui/material/styles" {
  interface TypographyVariants {
    stats: React.CSSProperties;
  }
  // allow configuration using `createTheme`
  interface TypographyVariantsOptions {
    stats?: React.CSSProperties;
  }
}

declare module "@mui/material/styles" {
  interface Palette {
    lineShade: {
      main: string;
    };
    neutralShade: {
      main: string;
      lighter: string;
      darker: string;
    };
  }
}

// Divider variant - big stats
declare module "@mui/material/Typography" {
  interface TypographyPropsVariantOverrides {
    stats: true;
  }
}

// Divider variant - bump
declare module "@mui/material/Divider" {
  interface DividerPropsVariantOverrides {
    bump: true;
    bumpDark: true;
    bumpRight: true;
    bumpRightDark: true;
  }
}

const getDesignTokens = (mode: PaletteMode): ThemeOptions => {
  const semanticColors = getSemanticColors(mode);

  return {
    shape: {
      borderRadius: radii.md,
    },

    typography: {
      fontFamily: fontFamilySans,
      fontWeightLight: 300,
      fontWeightRegular: 400,
      fontWeightBold: 600,
      h1: {
        fontFamily: fontFamilySerif,
        fontWeight: 300,
        letterSpacing: "-0.03em",
        lineHeight: 1.04,
      },
      h2: {
        fontFamily: fontFamilySerif,
        fontWeight: 300,
        letterSpacing: "-0.025em",
        lineHeight: 1.1,
      },
      h3: {
        fontFamily: fontFamilySerif,
        fontWeight: 300,
        letterSpacing: "-0.02em",
        lineHeight: 1.15,
      },
      h4: {
        fontFamily: fontFamilySans,
        fontWeight: 500,
        letterSpacing: "-0.015em",
      },
      h5: {
        fontFamily: fontFamilySans,
        fontWeight: 500,
        letterSpacing: "-0.01em",
      },
      h6: {
        fontFamily: fontFamilySans,
        fontWeight: 500,
        letterSpacing: "-0.01em",
      },
      stats: {
        fontFamily: fontFamilyMono,
        fontWeight: 400,
      },
      subtitle1: {
        fontFamily: fontFamilyMono,
        fontWeight: 500,
        textTransform: "uppercase",
        lineHeight: "1.25",
        letterSpacing: "0.08em",
      },
      subtitle2: {
        fontWeight: 400,
        fontSize: "1rem",
        textTransform: "capitalize",
        lineHeight: "1.25",
      },
    },

    palette: {
      mode,
      ...(mode === "light"
        ? {
            // light mode palette values - using new brand colors
            primary: {
              main: semanticColors.primary,
            },

            secondary: {
              main: semanticColors.secondary,
            },

            success: {
              main: semanticColors.status.success,
            },

            error: {
              main: semanticColors.status.error,
            },

            warning: {
              main: semanticColors.status.warning,
            },

            info: {
              main: semanticColors.status.info,
            },

            divider: semanticColors.border.light,

            action: {
              hover: alpha(semanticColors.primary, 0.06),
              selected: alpha(semanticColors.primary, 0.1),
            },

            background: {
              default: semanticColors.background.default,
              paper: semanticColors.background.paper,
            },

            text: {
              primary: semanticColors.text.primary,
              secondary: semanticColors.text.secondary,
              disabled: semanticColors.text.disabled,
            },

            lineShade: {
              main: semanticColors.border.main,
            },

            neutralShade: {
              main: lightSurfaces.fieldHover,
              lighter: lightSurfaces.raised,
              darker: lightSurfaces.field,
            },
          }
        : {
            // dark mode palette values - using new brand colors
            primary: {
              main: semanticColors.primary,
            },

            secondary: {
              main: semanticColors.secondary,
            },

            success: {
              main: semanticColors.status.success,
            },

            error: {
              main: semanticColors.status.error,
            },

            warning: {
              main: semanticColors.status.warning,
            },

            info: {
              main: semanticColors.status.info,
            },

            divider: semanticColors.border.light,

            action: {
              hover: alpha(semanticColors.primary, 0.08),
              selected: alpha(semanticColors.primary, 0.14),
            },

            background: {
              default: semanticColors.background.default,
              paper: semanticColors.background.paper,
            },

            text: {
              primary: semanticColors.text.primary,
              secondary: semanticColors.text.secondary,
              disabled: semanticColors.text.disabled,
            },

            lineShade: {
              main: semanticColors.border.main,
            },

            neutralShade: {
              main: brandColors.ink,
              lighter: brandColors.coal,
              darker: brandColors.black,
            },
          }),
    },

    components: {
      MuiCssBaseline: {
        styleOverrides: (theme) => ({
          body: {
            WebkitFontSmoothing: "antialiased",
            MozOsxFontSmoothing: "grayscale",
          },
          "a:focus-visible, button:focus-visible, [role='button']:focus-visible, [role='tab']:focus-visible, summary:focus-visible":
            {
              outline: `2px solid ${theme.palette.primary.main}`,
              outlineOffset: "2px",
            },
          "@media (prefers-reduced-motion: reduce)": {
            "*, *::before, *::after": {
              animationDuration: "0.01ms !important",
              animationIterationCount: "1 !important",
              transitionDuration: "0.01ms !important",
              scrollBehavior: "auto !important",
            },
          },
        }),
      },
      // Typography overrides
      MuiTypography: {
        styleOverrides: {
          subtitle2: {
            display: "block",
          },
        },
      },
      // Autocomplete overrides
      MuiAutocomplete: {
        styleOverrides: {
          root: () => ({
            listbox: {
              padding: "0",
            },
          }),
        },
      },

      // Link overrides - match original explorer styling
      MuiLink: {
        defaultProps: {
          underline: "none",
          color: "inherit",
        },
        styleOverrides: {
          root: {
            fontWeight: "400",
            textDecoration: "none",
          },
        },
      },

      // Paper overrides
      MuiPaper: {
        styleOverrides: {
          root: ({theme}) => ({
            backgroundImage: "none",
            borderRadius: theme.shape.borderRadius,
            boxShadow: "none",
          }),
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: ({theme}) => ({
            borderRadius: `${radii.md}px`,
            border: `1px solid ${theme.palette.divider}`,
            boxShadow: `0 16px 40px -12px ${alpha(theme.palette.common.black, 0.35)}`,
          }),
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: ({theme}) => ({
            borderRadius: 0,
            transition: `transform 500ms !important`,
            boxShadow: `0 25px 50px -12px ${alpha(theme.palette.common.black, 0.25)}`,
          }),
          root: ({theme}) => ({
            zIndex: theme.zIndex.drawer,
          }),
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: ({theme}) => ({
            borderRadius: `${radii.md}px`,
            border: `1px solid ${theme.palette.divider}`,
            boxShadow: `0 16px 36px -12px ${alpha(theme.palette.common.black, 0.28)}`,
          }),
        },
      },

      MuiInput: {
        styleOverrides: {
          root: () => ({
            borderRadius: 2,
          }),
        },
      },

      MuiFilledInput: {
        styleOverrides: {
          root: ({theme}) => ({
            borderRadius: `${theme.shape.borderRadius}px`,
            backgroundColor:
              theme.palette.mode === "dark"
                ? theme.palette.neutralShade.lighter
                : theme.palette.neutralShade.darker,
            transition: "none",
            "&.Mui-focused": {
              filter: `${
                theme.palette.mode === "dark"
                  ? "brightness(1.1)"
                  : "brightness(0.98)"
              }`,
              boxShadow: `0 0 0 3px ${alpha(theme.palette.primary.main, 0.5)}`,
            },
            "&:hover": {
              backgroundColor:
                theme.palette.mode === "dark"
                  ? theme.palette.neutralShade.main
                  : theme.palette.neutralShade.main,
              filter: `${
                theme.palette.mode === "dark"
                  ? "brightness(1.1)"
                  : "brightness(0.99)"
              }`,
            },
          }),
        },
      },

      MuiOutlinedInput: {
        styleOverrides: {
          root: ({theme}) => ({
            borderRadius: `${radii.sm}px`,
            "&.Mui-focused": {
              boxShadow: `0 0 0 2px ${alpha(theme.palette.primary.main, 0.25)}`,
            },
            ".MuiOutlinedInput-notchedOutline": {
              borderColor: theme.palette.divider,
            },
            "&:hover .MuiOutlinedInput-notchedOutline": {
              borderColor: theme.palette.lineShade.main,
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              borderColor: theme.palette.primary.main,
              borderWidth: "1px",
            },
          }),
        },
      },

      // Select overrides
      MuiSelect: {
        styleOverrides: {
          select: {
            borderRadius: `${radii.sm}px`,
          },
          outlined: {
            backgroundColor: "transparent",
          },
        },
      },
      MuiList: {
        styleOverrides: {
          root: {
            padding: 5,
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: `${radii.sm}px`,
          },
        },
      },

      // Table overrides
      MuiTable: {
        styleOverrides: {
          root: {
            borderCollapse: "separate",
            borderSpacing: "0px 0.5rem",
          },
        },
      },

      // Table Head overrides
      MuiTableHead: {
        styleOverrides: {
          root: {
            borderBottomWidth: "0",
            background: "transparent",
            borderSpacing: "0px",
          },
        },
      },

      // Table Body overrides
      MuiTableBody: {
        styleOverrides: {
          root: {
            position: "relative",
            "&::before": {
              content: '""',
              display: "block",
              height: 10,
            },
          },
        },
      },

      MuiTableRow: {
        styleOverrides: {
          head: {
            background: "transparent",
          },
        },
      },

      // Table Cell overrides
      MuiTableCell: {
        styleOverrides: {
          head: {
            border: "0",
            background: "transparent",
            paddingBottom: "0",
          },
          root: ({theme}) => ({
            padding: "0.7rem 1rem",
            whiteSpace: "nowrap",
            borderStyle: "solid",
            borderWidth: "0 0 0 0",
            borderColor: theme.palette.lineShade.main,
            "&:first-of-type": {
              borderRadius: `${theme.shape.borderRadius}px 0 0 ${theme.shape.borderRadius}px`,
            },
            "&:last-of-type": {
              borderRadius: `0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px 0`,
            },
          }),
        },
      },

      // Button overrides
      MuiButtonBase: {
        defaultProps: {
          disableRipple: true,
        },
        styleOverrides: {
          root: ({theme}) => ({
            "&.Mui-focusVisible, &:focus-visible": {
              outline: `2px solid ${theme.palette.primary.main}`,
              outlineOffset: "2px",
            },
          }),
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
          disableFocusRipple: true,
          disableRipple: true,
        },
        styleOverrides: {
          root: ({theme}) => ({
            borderRadius: `${radii.sm}px`,
            textTransform: "none",
            letterSpacing: "-0.01em",
            transition:
              "background-color 150ms ease, border-color 150ms ease, color 150ms ease, opacity 150ms ease",
            fontWeight: 500,
            "&:hover": {
              filter: "brightness(0.98)",
            },
            "&.Mui-disabled": {
              opacity: 0.5,
              color: theme.palette.text.disabled,
            },
          }),
          outlined: ({theme}) => ({
            borderColor: theme.palette.divider,
            color: theme.palette.text.primary,
            backgroundColor: theme.palette.background.paper,
            "&:hover": {
              borderColor: theme.palette.lineShade.main,
              backgroundColor: theme.palette.action.hover,
            },
          }),
        },
        variants: [
          {
            props: {variant: "primary"},
            style: ({theme}) => ({
              backgroundColor:
                theme.palette.mode === "dark"
                  ? theme.palette.primary.main
                  : theme.palette.text.primary,
              color:
                theme.palette.mode === "dark"
                  ? brandColors.black
                  : lightSurfaces.raised,
              fontSize: "0.9375rem",
              fontWeight: 500,
              padding: "10px 22px",
              minWidth: "8rem",
              "&:hover": {
                backgroundColor:
                  theme.palette.mode === "dark"
                    ? alpha(theme.palette.primary.main, 0.9)
                    : alpha(theme.palette.text.primary, 0.88),
              },
            }),
          },
          {
            props: {variant: "nav"},
            style: ({theme}) => ({
              textTransform: "none",
              color: theme.palette.text.secondary,
              fontSize: "0.875rem",
              fontWeight: 400,
              "&:hover": {
                background: "transparent",
                color: theme.palette.text.primary,
              },
              "&.active": {},
            }),
          },
        ],
      },
    },
  };
};

export default getDesignTokens;
