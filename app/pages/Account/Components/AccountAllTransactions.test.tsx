// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-006 — Account transactions error state & retry button
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import getDesignTokens from "../../../themes/theme";
import AccountAllTransactions, {
  AccountAllTransactionsWithPagination,
} from "./AccountAllTransactions";

const mockUseGetAccountAllTransactionVersions = vi.fn();
const mockUseGetAccountAllTransactionCount = vi.fn();
const mockUseFunctionFilter = vi.fn();
const mockUseGetAccountTransactionVersionsByFunction = vi.fn();

vi.mock("../../../api/hooks/useFunctionFilter", () => ({
  default: () => mockUseFunctionFilter(),
}));

vi.mock("../../../api/hooks/useGetAccountAllTransactions", () => ({
  ACCOUNT_TXN_PAGE_SIZE: 25,
  useGetAccountAllTransactionCount: (...args: unknown[]) =>
    mockUseGetAccountAllTransactionCount(...args),
  useGetAccountAllTransactionVersions: (...args: unknown[]) =>
    mockUseGetAccountAllTransactionVersions(...args),
  useGetAccountTransactionsByFunctionCount: () => 2,
  useGetAccountTransactionVersionsByFunction: (...args: unknown[]) =>
    mockUseGetAccountTransactionVersionsByFunction(...args),
}));

vi.mock("../../Transactions/Components/FunctionFilter", () => ({
  default: () => <div data-testid="function-filter" />,
}));

vi.mock("../../../global-config/GlobalConfig", () => ({
  useSdkV2Client: () => ({queryIndexer: vi.fn()}),
}));

vi.mock("../../../components/PageNumberPagination", () => ({
  default: () => <div data-testid="pagination" />,
  useCurrentPage: () => 1,
}));

vi.mock("../hooks/useLogEventWithBasic", () => ({
  useLogEventWithBasic: () => vi.fn(),
}));

vi.mock("../../Transactions/TransactionsTable", () => ({
  UserTransactionsTable: ({
    versions,
    isLoading,
  }: {
    versions: number[];
    isLoading?: boolean;
  }) => (
    <div data-testid="txn-table">
      {isLoading ? "loading" : `rows:${versions.length}`}
    </div>
  ),
}));

const theme = createTheme(getDesignTokens("light"));
const sampleAddress =
  "0x0000000000000000000000000000000000000000000000000000000000000001";

describe("FEAT-ACCOUNT-006 — AccountAllTransactionsWithPagination", () => {
  afterEach(() => {
    cleanup();
    mockUseGetAccountAllTransactionVersions.mockReset();
    mockUseGetAccountAllTransactionCount.mockReset();
    mockUseFunctionFilter.mockReset();
    mockUseGetAccountTransactionVersionsByFunction.mockReset();
  });

  it("renders ErrorState with a retry action when transaction versions fail to load", () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    mockUseGetAccountAllTransactionVersions.mockReturnValue({
      versions: [],
      isLoading: false,
      isError: true,
      error: new Error("timeout"),
      refetch,
    });

    render(
      <ThemeProvider theme={theme}>
        <AccountAllTransactionsWithPagination
          address={sampleAddress}
          numPages={4}
          countPerPage={25}
        />
      </ThemeProvider>,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Error Loading Transactions")).toBeTruthy();
    const retryBtn = screen.getByRole("button", {name: /Try Again/i});
    fireEvent.click(retryBtn);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("renders transaction rows when versions load successfully", () => {
    mockUseGetAccountAllTransactionVersions.mockReturnValue({
      versions: [100, 99, 98],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(
      <ThemeProvider theme={theme}>
        <AccountAllTransactionsWithPagination
          address={sampleAddress}
          numPages={1}
          countPerPage={25}
        />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("txn-table").textContent).toBe("rows:3");
  });

  it("renders count header, limited history alert when count fails, and filtered error/results views", () => {
    mockUseFunctionFilter.mockReturnValue({
      functionFilter: {address: "", module: "", functionName: ""},
      handleFunctionFilterChange: vi.fn(),
      clearFunctionFilter: vi.fn(),
      isFilterActive: false,
    });
    mockUseGetAccountAllTransactionCount.mockReturnValue({
      count: undefined,
      isLoading: false,
      isError: true,
    });
    mockUseGetAccountAllTransactionVersions.mockReturnValue({
      versions: [10],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const {rerender} = render(
      <ThemeProvider theme={theme}>
        <AccountAllTransactions address={sampleAddress} />
      </ThemeProvider>,
    );
    expect(screen.getByText("Transaction History Limited")).toBeTruthy();

    // Filtered error & results states
    mockUseFunctionFilter.mockReturnValue({
      functionFilter: {address: "0x1", module: "coin", functionName: ""},
      handleFunctionFilterChange: vi.fn(),
      clearFunctionFilter: vi.fn(),
      isFilterActive: true,
    });
    mockUseGetAccountTransactionVersionsByFunction.mockReturnValue({
      versions: [],
      isLoading: false,
      isError: true,
    });
    rerender(
      <ThemeProvider theme={theme}>
        <AccountAllTransactions address={sampleAddress} />
      </ThemeProvider>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();

    mockUseGetAccountTransactionVersionsByFunction.mockReturnValue({
      versions: [99, 98],
      isLoading: false,
      isError: false,
    });
    rerender(
      <ThemeProvider theme={theme}>
        <AccountAllTransactions address={sampleAddress} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("txn-table").textContent).toBe("rows:2");
  });
});
