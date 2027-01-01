// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-015 — Account Analytics tab, progressive Load older history, lazy sub-tab enrichment, and UI states
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type {ReactNode} from "react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import type {
  AccountHeatmapTransaction,
  AccountTransactionHeatmapData,
} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import getDesignTokens from "../../../../themes/theme";
import AnalyticsTab from "./index";

const mockUseGetIsGraphqlClientSupported = vi.fn<() => boolean>();
const mockUseGetAccountTransactionHeatmap = vi.fn();
const mockUseGetAccountAnalyticsGas = vi.fn();
const mockUseGetAccountAnalyticsCounterparties = vi.fn();
const mockHashButtonCalls = vi.fn();

vi.mock("../../../../api/hooks/useGraphqlClient", () => ({
  useGetIsGraphqlClientSupported: () => mockUseGetIsGraphqlClientSupported(),
}));

vi.mock("../../../../api/hooks/useGetAccountTransactionHeatmap", () => ({
  useGetAccountTransactionHeatmap: (...args: unknown[]) =>
    mockUseGetAccountTransactionHeatmap(...args),
  useGetAccountAnalyticsGas: (...args: unknown[]) =>
    mockUseGetAccountAnalyticsGas(...args),
  useGetAccountAnalyticsCounterparties: (...args: unknown[]) =>
    mockUseGetAccountAnalyticsCounterparties(...args),
}));

vi.mock("../../../../api/hooks/useGetPrice", () => ({
  useGetPrice: () => ({data: 10}),
}));

vi.mock("../../../../global-config/GlobalConfig", () => ({
  useNetworkName: () => "mainnet",
}));

vi.mock("../../../../routing", () => ({
  Link: ({to, children}: {to: string; children: ReactNode}) => (
    <a href={to}>{children}</a>
  ),
}));

vi.mock("../../../../components/HashButton", () => ({
  HashType: {ACCOUNT: "account"},
  default: (props: {hash: string; resolveName?: boolean}) => {
    mockHashButtonCalls(props);
    return <a href={`/account/${props.hash}`}>{props.hash.slice(0, 10)}</a>;
  },
}));

vi.mock("react-chartjs-2", () => ({
  Bar: ({data}: {data: {datasets: Array<{label?: string}>}}) => (
    <div data-testid="mock-bar-chart">{data.datasets[0]?.label ?? ""}</div>
  ),
}));

const lightTheme = createTheme(getDesignTokens("light"));
const darkTheme = createTheme(getDesignTokens("dark"));

function renderWithTheme(ui: ReactNode, mode: "light" | "dark" = "light") {
  return render(
    <ThemeProvider theme={mode === "dark" ? darkTheme : lightTheme}>
      {ui}
    </ThemeProvider>,
  );
}

function makeCoreHookResult(
  overrides: Partial<{
    data: AccountTransactionHeatmapData | undefined;
    isLoading: boolean;
    isError: boolean;
    refetch: ReturnType<typeof vi.fn>;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: ReturnType<typeof vi.fn>;
    isFetchNextPageError: boolean;
  }> = {},
) {
  return {
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    isFetchNextPageError: false,
    ...overrides,
  };
}

describe("FEAT-ACCOUNT-015 — AnalyticsTab & TransactionHeatmap", () => {
  const sampleAddress =
    "0x0000000000000000000000000000000000000000000000000000000000000001";

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T15:00:00Z"));
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockUseGetAccountAnalyticsGas.mockImplementation(
      (_addr: string, txns: AccountHeatmapTransaction[]) => ({
        transactions: txns,
        isLoading: false,
        isFetching: false,
        isError: false,
        refetch: vi.fn(),
      }),
    );
    mockUseGetAccountAnalyticsCounterparties.mockImplementation(
      (_addr: string, txns: AccountHeatmapTransaction[]) => ({
        transactions: txns,
        isFetching: false,
        isError: false,
        refetch: vi.fn(),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    mockUseGetIsGraphqlClientSupported.mockReset();
    mockUseGetAccountTransactionHeatmap.mockReset();
    mockUseGetAccountAnalyticsGas.mockReset();
    mockUseGetAccountAnalyticsCounterparties.mockReset();
    mockHashButtonCalls.mockReset();
  });

  it("renders indexer-unavailable notice when GraphQL is not supported", () => {
    mockUseGetIsGraphqlClientSupported.mockReturnValue(false);
    mockUseGetAccountTransactionHeatmap.mockReturnValue(makeCoreHookResult());

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(
      screen.getByText("Indexer unavailable on this network"),
    ).toBeTruthy();
    expect(
      screen.getByText(/requires the Aptos Indexer GraphQL API/i),
    ).toBeTruthy();
  });

  it("renders loading skeleton while heatmap transactions are fetching", () => {
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({isLoading: true}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(screen.getByRole("tab", {name: "Transaction Heatmap"})).toBeTruthy();
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("renders error state and triggers refetch on retry click", () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({isError: true, refetch}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Unable to load transaction heatmap")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name: "Try Again"}));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("renders empty state when account has zero transactions", () => {
    const data: AccountTransactionHeatmapData = {
      transactions: [],
      sampledRawRows: 0,
      pagesLoaded: 1,
      hasMore: false,
      isTruncated: false,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(screen.getByText("No transaction activity")).toBeTruthy();
    expect(
      screen.getByText(/no indexed user transactions to display/i),
    ).toBeTruthy();
  });

  it("explains system/validator-only samples and offers Load older history when hasNextPage is true", () => {
    const fetchNextPage = vi.fn();
    const data: AccountTransactionHeatmapData = {
      transactions: [],
      sampledRawRows: 100,
      pagesLoaded: 1,
      hasMore: true,
      isTruncated: true,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data, hasNextPage: true, fetchNextPage}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(
      screen.getByText(/100 most recent indexed records.*non-user/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name: "Load older history"}));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("renders KPIs, calendar heatmap grid, tooltips, keyboard nav, and legend without invoking lazy gas/counterparty hooks", () => {
    const data: AccountTransactionHeatmapData = {
      transactions: [
        {version: 10, timestampMs: Date.parse("2026-12-29T10:00:00Z")},
        {version: 9, timestampMs: Date.parse("2026-12-29T09:00:00Z")},
        {version: 8, timestampMs: Date.parse("2026-12-28T10:00:00Z")},
        {version: 7, timestampMs: Date.parse("2026-06-15T12:00:00Z")},
        {version: 6, timestampMs: Date.parse("2026-06-15T13:00:00Z")},
        {version: 5, timestampMs: Date.parse("2026-06-15T14:00:00Z")},
      ],
      sampledRawRows: 6,
      pagesLoaded: 1,
      hasMore: false,
      isTruncated: false,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />, "dark");

    // Default Heatmap sub-tab never triggers lazy gas or counterparty hooks
    expect(mockUseGetAccountAnalyticsGas).not.toHaveBeenCalled();
    expect(mockUseGetAccountAnalyticsCounterparties).not.toHaveBeenCalled();

    expect(screen.getByRole("tab", {name: "Transaction Heatmap"})).toBeTruthy();
    expect(
      screen.getByRole("heading", {name: "Transaction Heatmap"}),
    ).toBeTruthy();

    expect(screen.getByText("6")).toBeTruthy();
    expect(screen.getByText("3 / 365")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("2 days")).toBeTruthy();

    const grid = screen.getByRole("grid", {
      name: "Daily transaction activity heatmap",
    });
    expect(grid).toBeTruthy();
    const cells = screen.getAllByRole("gridcell");
    expect(cells).toHaveLength(365);

    const dec29Cell = cells.find(
      (el) => el.getAttribute("data-date") === "2026-12-29",
    );
    expect(dec29Cell).toBeTruthy();
    expect(dec29Cell?.getAttribute("data-count")).toBe("2");

    fireEvent.click(dec29Cell!);
    expect(dec29Cell?.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/2 transactions/i)).toBeTruthy();

    dec29Cell!.focus();
    fireEvent.keyDown(dec29Cell!, {key: "ArrowUp"});
    expect(document.activeElement?.getAttribute("data-date")).toBe(
      "2026-12-28",
    );

    expect(screen.getByText("Less")).toBeTruthy();
    expect(screen.getByText("More")).toBeTruthy();
  });

  it("displays bounded sampling disclosure with Load older history button when more pages exist", () => {
    const fetchNextPage = vi.fn();
    const data: AccountTransactionHeatmapData = {
      transactions: [
        {version: 2500, timestampMs: Date.parse("2026-12-29T10:00:00Z")},
        {version: 1, timestampMs: Date.parse("2026-11-01T10:00:00Z")},
      ],
      sampledRawRows: 100,
      pagesLoaded: 1,
      hasMore: true,
      isTruncated: true,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data, hasNextPage: true, fetchNextPage}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(
      screen.getByText(
        /Showing the most recent 2 transactions.*Older activity beyond this sample is not included/i,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name: "Load older history"}));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("displays partial-error disclosure when a follow-up page fails", () => {
    const data: AccountTransactionHeatmapData = {
      transactions: [
        {version: 500, timestampMs: Date.parse("2026-12-29T10:00:00Z")},
        {version: 1, timestampMs: Date.parse("2026-12-20T10:00:00Z")},
      ],
      sampledRawRows: 100,
      pagesLoaded: 1,
      hasMore: true,
      isTruncated: true,
      isPartialError: true,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data, hasNextPage: true}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />);

    expect(
      screen.getByText(/Additional history could not be loaded right now/i),
    ).toBeTruthy();
  });

  it("renders skeleton when address is not yet resolved", () => {
    mockUseGetAccountTransactionHeatmap.mockReturnValue(makeCoreHookResult());

    renderWithTheme(<AnalyticsTab address="" />);
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("supports hover/focus tooltips, full keyboard navigation, toggle deselect, and range switching", () => {
    const data: AccountTransactionHeatmapData = {
      transactions: [
        {version: 20, timestampMs: Date.parse("2026-12-29T10:00:00Z")},
        {version: 19, timestampMs: Date.parse("2026-12-20T10:00:00Z")},
        {version: 18, timestampMs: Date.parse("2025-07-04T12:00:00Z")},
      ],
      sampledRawRows: 3,
      pagesLoaded: 1,
      hasMore: false,
      isTruncated: false,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />, "light");

    const grid = screen.getByRole("grid");
    const cells = screen.getAllByRole("gridcell");
    const dec29Cell = cells.find(
      (el) => el.getAttribute("data-date") === "2026-12-29",
    )!;

    fireEvent.mouseEnter(dec29Cell);
    expect(screen.getByRole("tooltip")).toBeTruthy();
    expect(screen.getAllByText(/1 transaction/i).length).toBeGreaterThan(0);
    fireEvent.mouseLeave(grid);

    dec29Cell.focus();
    fireEvent.focus(dec29Cell);
    fireEvent.keyDown(dec29Cell, {key: "ArrowLeft"});
    expect(document.activeElement?.getAttribute("data-date")).toBe(
      "2026-12-22",
    );
    fireEvent.keyDown(document.activeElement!, {key: "ArrowRight"});
    expect(document.activeElement?.getAttribute("data-date")).toBe(
      "2026-12-29",
    );
    fireEvent.keyDown(document.activeElement!, {key: "Home"});
    expect(document.activeElement?.getAttribute("data-date")).toBe(
      "2025-12-30",
    );
    fireEvent.keyDown(document.activeElement!, {key: "ArrowDown"});
    expect(document.activeElement?.getAttribute("data-date")).toBe(
      "2025-12-31",
    );
    fireEvent.keyDown(document.activeElement!, {key: "End"});
    expect(document.activeElement?.getAttribute("data-date")).toBe(
      "2026-12-29",
    );
    fireEvent.blur(dec29Cell);

    fireEvent.click(dec29Cell);
    expect(dec29Cell.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(dec29Cell);
    expect(dec29Cell.getAttribute("aria-pressed")).toBe("false");

    const selectButton = screen.getByRole("combobox");
    fireEvent.mouseDown(selectButton);
    fireEvent.click(screen.getByRole("option", {name: "2025"}));
    expect(screen.getByText("1 / 365")).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", {name: "Last 365 Days"}));
    expect(screen.getByText("2 / 365")).toBeTruthy();
  });

  it("navigates across Top Modules, Top Counterparties (resolveName=false), and lazy Gas & Activity sub-tabs", async () => {
    vi.useRealTimers();
    const contractAddr =
      "0x000000000000000000000000000000000000000000000000000000000000000a";
    const peerAddr =
      "0x000000000000000000000000000000000000000000000000000000000000000b";

    const data: AccountTransactionHeatmapData = {
      transactions: [
        {
          version: 100,
          timestampMs: Date.now() - 2 * 86_400_000,
          contractAddress: contractAddr,
          moduleName: "router",
          functionName: "swap",
          gasFeeOctas: 50_000,
          txGasFeeOctas: 50_000,
          counterparties: [{address: peerAddr, direction: "out"}],
        },
        {
          version: 99,
          timestampMs: Date.now() - 3 * 86_400_000,
          contractAddress: contractAddr,
          moduleName: "router",
          functionName: "swap",
          gasFeeOctas: 150_000,
          txGasFeeOctas: 150_000,
          counterparties: [{address: peerAddr, direction: "in"}],
        },
      ],
      sampledRawRows: 100,
      pagesLoaded: 1,
      hasMore: true,
      isTruncated: true,
      isPartialError: false,
      maxTransactions: 1000,
    };

    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data, hasNextPage: true}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />, "dark");

    expect(screen.getByRole("tab", {name: "Transaction Heatmap"})).toBeTruthy();
    const modulesTab = screen.getByRole("tab", {name: "Top Modules / dApps"});
    const counterpartiesTab = screen.getByRole("tab", {
      name: "Top Counterparties",
    });
    const gasTab = screen.getByRole("tab", {name: "Gas & Activity"});

    // Top Modules uses core query only (0 extra enrichment hooks)
    fireEvent.click(modulesTab);
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", {name: "Top Modules & dApps"}),
        ).toBeTruthy();
      },
      {timeout: 5000},
    );
    expect(mockUseGetAccountAnalyticsGas).not.toHaveBeenCalled();
    expect(mockUseGetAccountAnalyticsCounterparties).not.toHaveBeenCalled();
    expect(screen.getAllByText(/router/).length).toBeGreaterThan(0);
    expect(screen.getByText("swap")).toBeTruthy();
    expect(
      screen.getByText(/Showing the most recent 2 transactions/i),
    ).toBeTruthy();

    // Top Counterparties lazily activates counterparty hook and disables ANS resolveName
    fireEvent.click(counterpartiesTab);
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", {name: "Top Counterparties"}),
        ).toBeTruthy();
      },
      {timeout: 5000},
    );
    expect(mockUseGetAccountAnalyticsCounterparties).toHaveBeenCalled();
    expect(mockUseGetAccountAnalyticsGas).not.toHaveBeenCalled();
    expect(
      screen.getByRole("table", {name: "Top counterparties table"}),
    ).toBeTruthy();
    expect(mockHashButtonCalls).toHaveBeenCalled();
    for (const [props] of mockHashButtonCalls.mock.calls) {
      expect(props.resolveName).toBe(false);
    }

    // Gas & Activity lazily activates gas hook
    fireEvent.click(gasTab);
    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", {name: "Daily Gas Spent (APT)"}),
        ).toBeTruthy();
      },
      {timeout: 5000},
    );
    expect(mockUseGetAccountAnalyticsGas).toHaveBeenCalled();
    expect(
      screen.getByRole("heading", {name: "Daily Transaction Volume"}),
    ).toBeTruthy();
    expect(screen.getAllByTestId("mock-bar-chart")).toHaveLength(2);
    expect(screen.getByText(/0\.0020 APT/)).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", {name: "Last 30 Days"}));
    expect(screen.getByText(/2 \/ 30/)).toBeTruthy();
  });

  it("shows transaction gas source notice when account did not pay gas directly", async () => {
    vi.useRealTimers();
    const contractData: AccountTransactionHeatmapData = {
      transactions: [
        {
          version: 200,
          timestampMs: Date.now() - 86_400_000,
          gasFeeOctas: 0,
          txGasFeeOctas: 120_000,
        },
      ],
      sampledRawRows: 1,
      pagesLoaded: 1,
      hasMore: false,
      isTruncated: false,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data: contractData}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />, "light");
    fireEvent.click(screen.getByRole("tab", {name: "Gas & Activity"}));
    await waitFor(() => {
      expect(
        screen.getByText(/This account did not directly pay gas/i),
      ).toBeTruthy();
    });
  });

  it("renders empty states on the sub-tabs when no transactions match", async () => {
    vi.useRealTimers();
    const emptyData: AccountTransactionHeatmapData = {
      transactions: [],
      sampledRawRows: 0,
      pagesLoaded: 1,
      hasMore: false,
      isTruncated: false,
      isPartialError: false,
      maxTransactions: 1000,
    };
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({data: emptyData}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />, "light");

    fireEvent.click(screen.getByRole("tab", {name: "Top Modules / dApps"}));
    await waitFor(() => {
      expect(screen.getByText("No module interactions found")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("tab", {name: "Top Counterparties"}));
    await waitFor(() => {
      expect(screen.getByText("No counterparties found")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("tab", {name: "Gas & Activity"}));
    await waitFor(() => {
      expect(screen.getByText("No transaction activity")).toBeTruthy();
    });
  });

  it("renders error states with retry on the sub-tabs", async () => {
    vi.useRealTimers();
    const refetch = vi.fn();
    mockUseGetAccountTransactionHeatmap.mockReturnValue(
      makeCoreHookResult({isError: true, refetch}),
    );

    renderWithTheme(<AnalyticsTab address={sampleAddress} />, "dark");

    fireEvent.click(screen.getByRole("tab", {name: "Top Modules / dApps"}));
    await waitFor(() => {
      expect(screen.getByRole("button", {name: /try again/i})).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", {name: /try again/i}));

    fireEvent.click(screen.getByRole("tab", {name: "Top Counterparties"}));
    await waitFor(() => {
      expect(screen.getByRole("button", {name: /try again/i})).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("tab", {name: "Gas & Activity"}));
    await waitFor(() => {
      expect(screen.getByRole("button", {name: /try again/i})).toBeTruthy();
    });
    expect(refetch).toHaveBeenCalled();
  });
});
