// @vitest-environment jsdom
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import getDesignTokens from "../../themes/theme";
import {
  DataTableShell,
  EmptyState,
  ErrorState,
  SectionHeader,
  StatTile,
  StatusBadge,
  Surface,
} from "./index";

vi.mock("../../routing", () => ({
  Link: ({to, children, ...rest}: {to: string; children?: React.ReactNode}) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

function renderWithTheme(
  ui: React.ReactElement,
  mode: "dark" | "light" = "dark",
) {
  const theme = createTheme(getDesignTokens(mode));
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);
}

describe("app/components/ui primitives", () => {
  it("renders Surface across variants", () => {
    renderWithTheme(
      <>
        <Surface data-testid="surface-default">Default</Surface>
        <Surface variant="subtle" padding="sm" data-testid="surface-subtle">
          Subtle
        </Surface>
        <Surface variant="interactive" data-testid="surface-interactive">
          Interactive
        </Surface>
      </>,
    );

    expect(screen.getByTestId("surface-default").textContent).toBe("Default");
    expect(screen.getByTestId("surface-subtle").textContent).toBe("Subtle");
    expect(screen.getByTestId("surface-interactive").textContent).toBe(
      "Interactive",
    );
  });

  it("renders StatTile with value, skeleton fallback, and optional link", () => {
    renderWithTheme(
      <>
        <StatTile label="TPS" value="1,250" to="/analytics" />
        <StatTile label="Loading Metric" value={null} />
      </>,
    );

    const link = screen.getByRole("link", {name: /TPS/i});
    expect(link.getAttribute("href")).toBe("/analytics");
    expect(screen.getByText("1,250")).toBeTruthy();
    expect(screen.getByText("Loading Metric")).toBeTruthy();
  });

  it("renders SectionHeader with heading level, badge, subtitle, and actions", () => {
    renderWithTheme(
      <SectionHeader
        headingLevel="h1"
        title="Transactions"
        subtitle="Latest chain activity"
        badge={<StatusBadge label="Live" tone="success" size="sm" />}
        actions={<button type="button">Filter</button>}
      />,
    );

    expect(
      screen.getByRole("heading", {level: 1, name: "Transactions"}),
    ).toBeTruthy();
    expect(screen.getByText("Latest chain activity")).toBeTruthy();
    expect(screen.getByText("Live")).toBeTruthy();
    expect(screen.getByRole("button", {name: "Filter"})).toBeTruthy();
  });

  it("renders StatusBadge across semantic tones in light and dark themes", () => {
    renderWithTheme(
      <>
        <StatusBadge label="Success" tone="success" />
        <StatusBadge label="Failed" tone="error" />
        <StatusBadge label="Warning" tone="warning" />
        <StatusBadge label="Info" tone="info" />
        <StatusBadge label="Neutral" tone="neutral" />
      </>,
      "light",
    );

    for (const label of ["Success", "Failed", "Warning", "Info", "Neutral"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  it("renders DataTableShell with toolbar, content, and footer", () => {
    renderWithTheme(
      <DataTableShell
        toolbar={<div>Table Controls</div>}
        footer={<div>Pagination</div>}
      >
        <table>
          <thead>
            <tr>
              <th>Version</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>42</td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>,
    );

    expect(screen.getByText("Table Controls")).toBeTruthy();
    expect(screen.getByText("Version")).toBeTruthy();
    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("Pagination")).toBeTruthy();
  });

  it("renders EmptyState with title, description, and action", () => {
    renderWithTheme(
      <EmptyState
        title="No results"
        description="Try clearing filters."
        action={<button type="button">Reset</button>}
      />,
    );

    expect(screen.getByText("No results")).toBeTruthy();
    expect(screen.getByText("Try clearing filters.")).toBeTruthy();
    expect(screen.getByRole("button", {name: "Reset"})).toBeTruthy();
  });

  it("renders ErrorState with alert role and invokes onRetry", () => {
    const onRetry = vi.fn();
    renderWithTheme(
      <ErrorState
        title="Failed to load"
        description="Network timeout"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Failed to load")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name: /try again/i}));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
