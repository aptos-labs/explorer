// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-015 — Lazy loading of Account Analytics tab and cached data reuse across tab switches
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, render, screen, waitFor} from "@testing-library/react";
import {renderToString} from "react-dom/server";
import {afterEach, describe, expect, it, vi} from "vitest";
import getDesignTokens from "../../themes/theme";
import {getAccountTabHeadLabel} from "./accountTabLabels";
import AccountTabs from "./Tabs";

const mockNavigate = vi.fn();
const mockQueryIndexer = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({}),
}));

vi.mock("../../routing", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("../../global-config", () => ({
  useSdkV2Client: () => ({queryIndexer: mockQueryIndexer}),
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

vi.mock("../../api/hooks/useGraphqlClient", () => ({
  useGetIsGraphqlClientSupported: () => true,
}));

vi.mock("./Index", () => ({
  accountPagePath: (isObject: boolean) => (isObject ? "object" : "account"),
}));

vi.mock("../../components/PageLoadSkeletons", () => ({
  AnalyticsTabSkeleton: () => (
    <div data-testid="analytics-tab-skeleton">Loading analytics...</div>
  ),
  ContentRowsSkeleton: () => <div />,
  ResourcesListSkeleton: () => <div />,
  TabStripSkeleton: () => <div />,
}));

vi.mock("./Tabs/InfoTab", () => ({
  default: () => <div data-testid="mock-info-tab">Info Tab</div>,
}));

vi.mock("./Tabs/TransactionsTab", () => ({
  default: () => <div data-testid="mock-txns-tab">Transactions Tab</div>,
}));

vi.mock("./Tabs/CoinsTab", () => ({default: () => <div />}));
vi.mock("./Tabs/TokensTab", () => ({default: () => <div />}));
vi.mock("./Tabs/MultisigTab", () => ({default: () => <div />}));
vi.mock("./Tabs/ResourcesTab", () => ({default: () => <div />}));
vi.mock("./Tabs/ModulesTab", () => ({default: () => <div />}));

const lightTheme = createTheme(getDesignTokens("light"));
const sampleAddress =
  "0x0000000000000000000000000000000000000000000000000000000000000001";

describe("FEAT-ACCOUNT-015 — AccountTabs Analytics lazy loading & caching", () => {
  afterEach(() => {
    cleanup();
    mockNavigate.mockReset();
    mockQueryIndexer.mockReset();
  });

  it("does not query heatmap on non-analytics tabs, lazily loads on analytics, and serves cache on revisit", async () => {
    mockQueryIndexer.mockResolvedValue({
      p0: [
        {
          transaction_version: 42,
          user_transaction: {timestamp: "2026-12-29T10:00:00"},
        },
      ],
      p1: [],
    });

    const queryClient = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });

    const renderTabs = (currentTab: "info" | "analytics") => (
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={lightTheme}>
          <AccountTabs
            address={sampleAddress}
            currentTab={currentTab}
            tabValues={["transactions", "analytics", "info"]}
          />
        </ThemeProvider>
      </QueryClientProvider>
    );

    // 1. Visiting a non-analytics tab never fetches heatmap data
    const {rerender} = render(renderTabs("info"));
    expect(screen.getByTestId("mock-info-tab")).toBeTruthy();
    expect(mockQueryIndexer).not.toHaveBeenCalled();

    // 2. Switching to Analytics lazily loads AnalyticsTab and fetches once
    rerender(renderTabs("analytics"));
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", {name: "Transaction Heatmap"}),
        ).toBeTruthy();
      },
      {timeout: 5000},
    );
    expect(mockQueryIndexer).toHaveBeenCalledTimes(1);

    // 3. Switching away and returning serves the cached heatmap with zero extra queries
    rerender(renderTabs("info"));
    expect(screen.getByTestId("mock-info-tab")).toBeTruthy();

    rerender(renderTabs("analytics"));
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", {name: "Transaction Heatmap"}),
        ).toBeTruthy();
      },
      {timeout: 5000},
    );
    expect(mockQueryIndexer).toHaveBeenCalledTimes(1);
  });

  it("returns localized head label for the analytics tab", () => {
    expect(getAccountTabHeadLabel("analytics")).toBe("Analytics");
  });

  it("renders AnalyticsTabSkeleton during SSR without triggering React lazy Suspense errors (#419)", () => {
    const queryClient = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const html = renderToString(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={lightTheme}>
          <AccountTabs
            address={sampleAddress}
            currentTab="analytics"
            tabValues={["transactions", "analytics", "info"]}
          />
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(html).toContain("analytics-tab-skeleton");
    expect(mockQueryIndexer).not.toHaveBeenCalled();
  });
});
