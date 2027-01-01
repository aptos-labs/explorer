// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-006 — Account transactions error state & retry button
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import getDesignTokens from "../../../themes/theme";
import {AccountAllTransactionsWithPagination} from "./AccountAllTransactions";

const mockUseGetAccountAllTransactionVersions = vi.fn();

vi.mock("../../../api/hooks/useGetAccountAllTransactions", () => ({
  ACCOUNT_TXN_PAGE_SIZE: 25,
  useGetAccountAllTransactionCount: () => ({
    count: 100,
    isLoading: false,
    isError: false,
  }),
  useGetAccountAllTransactionVersions: (...args: unknown[]) =>
    mockUseGetAccountAllTransactionVersions(...args),
  useGetAccountTransactionsByFunctionCount: () => undefined,
  useGetAccountTransactionVersionsByFunction: () => ({
    versions: [],
    isLoading: false,
    isError: false,
  }),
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
});
