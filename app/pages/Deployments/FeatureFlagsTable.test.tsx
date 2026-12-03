// @vitest-environment jsdom
// Covers FEAT-RELEASES-001
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {I18nProvider} from "../../i18n";
import {ExplorerSettingsProvider} from "../../settings";
import getDesignTokens from "../../themes/theme";
import {FeatureFlagsTable} from "./FeatureFlagsTable";

const mockUseGetNetworkStatus = vi.fn();
const mockUseAptosFeatureFlagUpstreamNames = vi.fn();

vi.mock("../../api/hooks/useGetNetworkStatus", () => ({
  useGetNetworkStatus: (network: string) => mockUseGetNetworkStatus(network),
}));

vi.mock("../../api/hooks/useAptosFeatureFlagUpstreamNames", () => ({
  useAptosFeatureFlagUpstreamNames: () =>
    mockUseAptosFeatureFlagUpstreamNames(),
}));

const theme = createTheme(getDesignTokens("light"));

function renderTable() {
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false}},
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <ExplorerSettingsProvider>
          <I18nProvider>
            <FeatureFlagsTable />
          </I18nProvider>
        </ExplorerSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockUseAptosFeatureFlagUpstreamNames.mockReturnValue({
    data: undefined,
    isLoading: false,
    isSuccess: false,
  });
  mockUseGetNetworkStatus.mockImplementation((network: string) => ({
    data: {
      enabledFeatures: network === "devnet" ? [1, 9, 131] : [1, 9],
    },
    isLoading: false,
    isFetching: false,
    isError: false,
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FEAT-RELEASES-001 — FeatureFlagsTable", () => {
  it("renders AIP links for AIP-tied feature flags and a dash for unlinked flags", () => {
    renderTable();

    expect(screen.getByRole("columnheader", {name: "AIP"})).toBeTruthy();

    // Switch to All so both AIP-linked and unlinked flags are visible
    fireEvent.click(screen.getByRole("button", {name: "All"}));

    const flag9Row = screen.getByText("Resource Groups").closest("tr");
    expect(flag9Row).not.toBeNull();
    const flag9Link = within(flag9Row as HTMLElement).getByRole("link", {
      name: "Open AIP-9 on GitHub",
    });
    expect(flag9Link.textContent).toContain("AIP-9");
    expect(flag9Link.getAttribute("href")).toBe(
      "https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-009-resource-groups.md",
    );
    expect(flag9Link.getAttribute("target")).toBe("_blank");
    expect(flag9Link.getAttribute("rel")).toBe("noopener noreferrer");

    const flag1Row = screen.getByText("Code Dependency Check").closest("tr");
    expect(flag1Row).not.toBeNull();
    expect(within(flag1Row as HTMLElement).queryByRole("link")).toBeNull();
    expect(within(flag1Row as HTMLElement).getByText("—")).toBeTruthy();

    // Newly added flags 131 and 132 render with their curated names
    expect(
      screen.getByText("Check Phantom Params Behind References"),
    ).toBeTruthy();
    expect(screen.getByText("Check Borrow Field Handle Shape")).toBeTruthy();
  });

  it("shows differences in the default filter view including new flags", () => {
    renderTable();

    expect(
      screen.getByText("Check Phantom Params Behind References"),
    ).toBeTruthy();
    expect(screen.queryByText("Resource Groups")).toBeNull();
  });
});
