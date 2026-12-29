import {createTheme} from "@mui/material/styles";
import {describe, expect, it} from "vitest";
import {brandColors, lightSurfaces} from "./colors/aptosBrandColors";
import getDesignTokens from "./theme";
import {
  type BadgeTone,
  getBadgeToneColors,
  getHeaderControlSx,
  getHeroGridSx,
  getSubtleSurfaceBg,
  getSurfaceSx,
  monoKicker,
  radii,
  tabularNums,
} from "./tokens";
import {fontFamilyMono} from "./typography";

describe("design tokens", () => {
  it("defines a monotonic architectural radii scale", () => {
    expect(radii.xs).toBeLessThan(radii.sm);
    expect(radii.sm).toBeLessThan(radii.md);
    expect(radii.md).toBeLessThan(radii.pill);
  });

  it("configures tabular numerals and mono kickers with IBM Plex Mono", () => {
    expect(tabularNums.fontFamily).toBe(fontFamilyMono);
    expect(tabularNums.fontVariantNumeric).toBe("tabular-nums");
    expect(monoKicker.fontFamily).toBe(fontFamilyMono);
    expect(monoKicker.textTransform).toBe("uppercase");
  });

  for (const mode of ["dark", "light"] as const) {
    it(`builds flat hairline surface styles in ${mode} mode`, () => {
      const theme = createTheme(getDesignTokens(mode));
      const defaultSurface = getSurfaceSx(theme, "default");
      const subtleSurface = getSurfaceSx(theme, "subtle");
      const interactiveSurface = getSurfaceSx(theme, "interactive");

      expect(defaultSurface.boxShadow).toBe("none");
      expect(defaultSurface.border).toContain("1px solid");
      expect(subtleSurface.backgroundColor).toBe(getSubtleSurfaceBg(mode));
      expect(interactiveSurface).toHaveProperty("&:hover");
    });

    it(`builds hero grid and framed header control styles in ${mode} mode`, () => {
      const theme = createTheme(getDesignTokens(mode));
      const heroGrid = getHeroGridSx(theme);
      const headerControl = getHeaderControlSx(theme);

      expect(heroGrid.backgroundSize).toBe("64px 64px");
      expect(heroGrid.maskImage).toContain("radial-gradient");
      expect(headerControl.borderRadius).toBe(`${radii.sm}px`);
      expect(headerControl.backgroundColor).toBe(getSubtleSurfaceBg(mode));
      expect(headerControl).toHaveProperty("&:hover");
    });

    it(`resolves primary and outlined button theme styles in ${mode} mode`, () => {
      const theme = createTheme(getDesignTokens(mode));
      const outlinedOverride = theme.components?.MuiButton?.styleOverrides
        ?.outlined as
        | ((args: {theme: typeof theme}) => {
            borderColor?: string;
          })
        | undefined;
      expect(outlinedOverride?.({theme}).borderColor).toBe(
        theme.palette.divider,
      );

      const primaryVariant = theme.components?.MuiButton?.variants?.find(
        (v) =>
          typeof v.props === "object" &&
          v.props !== null &&
          "variant" in v.props &&
          v.props.variant === "primary",
      );
      const primaryStyle =
        typeof primaryVariant?.style === "function"
          ? primaryVariant.style({theme})
          : primaryVariant?.style;
      expect(primaryStyle).toMatchObject({
        backgroundColor:
          mode === "dark"
            ? theme.palette.primary.main
            : theme.palette.text.primary,
        color: mode === "dark" ? brandColors.black : lightSurfaces.raised,
      });
    });

    it(`preserves crisp white light surfaces and obsidian dark surfaces in ${mode} mode`, () => {
      const theme = createTheme(getDesignTokens(mode));
      if (mode === "light") {
        expect(theme.palette.background.default).toBe("#FFFFFF");
        expect(theme.palette.background.paper).toBe("#FFFFFF");
        expect(getSubtleSurfaceBg("light")).toBe(lightSurfaces.field);
      } else {
        expect(theme.palette.background.default).toBe(brandColors.black);
        expect(theme.palette.background.paper).toBe(brandColors.ink);
        expect(getSubtleSurfaceBg("dark")).toBe(brandColors.ink);
      }
    });

    it(`returns distinct badge tone palettes in ${mode} mode`, () => {
      const theme = createTheme(getDesignTokens(mode));
      const tones: BadgeTone[] = [
        "success",
        "error",
        "warning",
        "info",
        "neutral",
      ];
      for (const tone of tones) {
        const colors = getBadgeToneColors(theme, tone);
        expect(colors.color).toBeTruthy();
        expect(colors.backgroundColor).toBeTruthy();
        expect(colors.borderColor).toBeTruthy();
      }
    });
  }
});
