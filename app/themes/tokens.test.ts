import {createTheme} from "@mui/material/styles";
import {describe, expect, it} from "vitest";
import getDesignTokens from "./theme";
import {
  type BadgeTone,
  getBadgeToneColors,
  getSubtleSurfaceBg,
  getSurfaceSx,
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

  it("configures tabular numerals with IBM Plex Mono", () => {
    expect(tabularNums.fontFamily).toBe(fontFamilyMono);
    expect(tabularNums.fontVariantNumeric).toBe("tabular-nums");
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
