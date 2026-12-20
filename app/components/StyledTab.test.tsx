// @vitest-environment jsdom
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";
import getDesignTokens from "../themes/theme";
import StyledTab from "./StyledTab";
import StyledTabs from "./StyledTabs";

afterEach(cleanup);

describe("StyledTab", () => {
  for (const mode of ["dark", "light"] as const) {
    it(`renders primary and secondary tab positions in ${mode} mode`, () => {
      const theme = createTheme(getDesignTokens(mode));
      render(
        <ThemeProvider theme={theme}>
          <StyledTabs value={0}>
            <StyledTab label="Overview" isFirst isLast={false} />
            <StyledTab label="Events" isFirst={false} isLast={false} />
            <StyledTab label="Changes" isFirst={false} isLast secondary />
          </StyledTabs>
        </ThemeProvider>,
      );

      expect(screen.getByRole("tab", {name: "Overview"})).toBeTruthy();
      expect(screen.getByRole("tab", {name: "Events"})).toBeTruthy();
      expect(screen.getByRole("tab", {name: "Changes"})).toBeTruthy();
    });
  }
});
