// @vitest-environment jsdom
// Covers FEAT-TXLIST-003 / FEAT-ACCOUNT-006 — UserTransactionsTable batched GraphQL hydration & REST fallback
import {createTheme, ThemeProvider} from "@mui/material/styles";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {Types} from "~/types/aptos";
import type {UserTransactionSummary} from "../../api/hooks/useGetUserTransactionSummaries";
import getDesignTokens from "../../themes/theme";
import {UserTransactionsTable} from "./TransactionsTable";

const mockUseGetUserTransactionSummaries = vi.fn();
const mockUseGetTransaction = vi.fn();
const mockUseGetIsGraphqlClientSupported = vi.fn();
const mockGetLedgerInfo = vi.fn();
const mockHasFreshPrunedWatermark = vi.fn();
const mockUseMediaQuery = vi.fn();

vi.mock("@mui/material", async () => {
  const actual =
    await vi.importActual<typeof import("@mui/material")>("@mui/material");
  return {
    ...actual,
    useMediaQuery: (...args: unknown[]) => mockUseMediaQuery(...args),
  };
});

vi.mock("../../api", () => ({
  getLedgerInfo: (...args: unknown[]) => mockGetLedgerInfo(...args),
}));

vi.mock("../../api/archivalNode", () => ({
  hasFreshPrunedWatermark: (...args: unknown[]) =>
    mockHasFreshPrunedWatermark(...args),
}));

vi.mock("../../api/hooks/useGetTransaction", () => ({
  useGetTransaction: (...args: unknown[]) => mockUseGetTransaction(...args),
}));

vi.mock("../../api/hooks/useGetUserTransactionSummaries", () => ({
  useGetUserTransactionSummaries: (...args: unknown[]) =>
    mockUseGetUserTransactionSummaries(...args),
}));

vi.mock("../../api/hooks/useGraphqlClient", () => ({
  useGetIsGraphqlClientSupported: () => mockUseGetIsGraphqlClientSupported(),
}));

vi.mock("../../global-config", () => ({
  useAptosClient: () => ({}),
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

vi.mock("../../routing", () => ({
  Link: ({children, to}: {children: React.ReactNode; to: string}) => (
    <a href={to}>{children}</a>
  ),
  useAugmentToWithGlobalSearchParams: () => (to: string) => to,
  useNavigate: () => vi.fn(),
}));

vi.mock("../../components/HashButton", () => ({
  HashType: {ACCOUNT: "account"},
  default: ({hash}: {hash: string}) => (
    <span data-testid="hash-button">{hash}</span>
  ),
}));

vi.mock(
  "../../components/IndividualPageContent/ContentValue/GasFeeValue",
  () => ({
    default: ({gasUsed}: {gasUsed: string}) => (
      <span data-testid="gas-fee">{gasUsed}</span>
    ),
  }),
);

vi.mock(
  "../../components/IndividualPageContent/ContentValue/IntegerValue",
  () => ({
    default: ({value}: {value: string | number | null}) => (
      <span data-testid="integer-value">{String(value ?? "")}</span>
    ),
  }),
);

vi.mock("../../components/PageLoadSkeletons", () => ({
  TransactionCardSkeleton: () => <div data-testid="card-skeleton" />,
  TransactionRowSkeleton: ({columnCount}: {columnCount: number}) => (
    <tr data-testid="row-skeleton">
      <td colSpan={columnCount} />
    </tr>
  ),
}));

vi.mock("../../components/PostQuantumBadge", () => ({
  PostQuantumTransactionBadge: () => null,
}));

vi.mock("../../components/StyledTooltip", () => ({
  default: ({children}: {children: React.ReactNode}) => <>{children}</>,
}));

vi.mock("../../components/Table/VirtualizedTableBody", () => ({
  default: ({children}: {children: React.ReactNode}) => (
    <tbody>{children}</tbody>
  ),
}));

vi.mock("../../components/TransactionStatus", () => ({
  TableTransactionStatus: ({success}: {success: boolean}) => (
    <span data-testid="txn-status">{success ? "ok" : "fail"}</span>
  ),
}));

vi.mock("../../components/TransactionType", () => ({
  TransactionTypeName: {User: "user_transaction"},
  TableTransactionType: ({type}: {type: string}) => (
    <span data-testid="txn-type">{type}</span>
  ),
}));

vi.mock("../../components/ui", () => ({
  DataTableShell: ({children}: {children: React.ReactNode}) => (
    <div data-testid="data-table-shell">{children}</div>
  ),
}));

vi.mock("../Transaction/Tabs/Components/TransactionFunction", () => ({
  default: ({transaction}: {transaction: Types.Transaction}) => (
    <span data-testid="txn-fn">
      {"payload" in transaction && "function" in transaction.payload
        ? transaction.payload.function
        : "other"}
    </span>
  ),
}));

vi.mock("../Transaction/utils", () => ({
  getTransactionCounterparty: () => ({
    address: "0xfallback",
    role: "smartContract",
  }),
}));

vi.mock("../utils", () => ({
  getTableFormattedTimestamp: (ts: string) => ts,
  truncateAddress: (addr: string) => addr.slice(0, 10),
}));

vi.mock("./Components/TokenTransferDisplay", () => ({
  TokenTransferModalProvider: ({children}: {children: React.ReactNode}) => (
    <>{children}</>
  ),
  default: ({
    indexerActivities,
    address,
  }: {
    indexerActivities?: unknown[];
    address?: string;
  }) => (
    <span
      data-testid="token-transfer"
      data-indexer-count={indexerActivities?.length ?? "none"}
      data-address={address ?? ""}
    />
  ),
}));

vi.mock("./Components/TransactionTypeTooltip", () => ({
  default: () => null,
}));

const SENDER =
  "0x0000000000000000000000000000000000000000000000000000000000000aaa";
const RECEIVER =
  "0x0000000000000000000000000000000000000000000000000000000000000bbb";
const APT_FA =
  "0x000000000000000000000000000000000000000000000000000000000000000a";

function makeSummary(version: number): UserTransactionSummary {
  const transaction: Types.Transaction_UserTransaction = {
    type: "user_transaction",
    version: String(version),
    hash: "",
    state_change_hash: "",
    event_root_hash: "",
    state_checkpoint_hash: null,
    gas_used: "100",
    success: true,
    vm_status: "Executed successfully",
    accumulator_root_hash: "",
    changes: [],
    sender: SENDER,
    sequence_number: "1",
    max_gas_amount: "2000",
    gas_unit_price: "100",
    expiration_timestamp_secs: "1767225660",
    payload: {
      type: "entry_function_payload",
      function: "0x1::aptos_account::transfer",
      type_arguments: [],
      arguments: [],
    },
    events: [
      {
        guid: {creation_number: "0", account_address: "0x0"},
        sequence_number: "0",
        type: "0x1::transaction_fee::FeeStatement",
        data: {
          total_charge_gas_units: "100",
          storage_fee_refund_octas: "0",
        },
      },
    ],
    timestamp: "1767225600000000",
  };
  return {
    transaction,
    counterparty: {address: RECEIVER, role: "receiver"},
    transferActivities: [
      {
        transaction_version: version,
        amount: "100000000",
        asset_type: APT_FA,
        owner_address: RECEIVER,
        type: "0x1::fungible_asset::Deposit",
        metadata: {asset_type: APT_FA, decimals: 8, symbol: "APT"},
      },
    ],
  };
}

const theme = createTheme(getDesignTokens("light"));

function renderTable(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false}},
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>{ui}</ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("FEAT-TXLIST-003 / FEAT-ACCOUNT-006 — UserTransactionsTable", () => {
  afterEach(() => {
    cleanup();
    mockUseGetUserTransactionSummaries.mockReset();
    mockUseGetTransaction.mockReset();
    mockUseGetIsGraphqlClientSupported.mockReset();
    mockGetLedgerInfo.mockReset();
    mockHasFreshPrunedWatermark.mockReset();
    mockUseMediaQuery.mockReset();
  });

  it("renders all rows from batched GraphQL summaries with zero per-row REST calls and skips watermark seeding", () => {
    mockUseMediaQuery.mockReturnValue(false);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockHasFreshPrunedWatermark.mockReturnValue(false);

    const versions = [200, 199, 198];
    const summaries = new Map<number, UserTransactionSummary>(
      versions.map((v) => [v, makeSummary(v)]),
    );
    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: summaries,
      isPending: false,
      isError: false,
    });

    renderTable(
      <UserTransactionsTable versions={versions} address={RECEIVER} />,
    );

    expect(mockUseGetTransaction).not.toHaveBeenCalled();
    expect(mockGetLedgerInfo).not.toHaveBeenCalled();
    // Counterparty override & indexerActivities forwarded to every summarized row
    expect(screen.getAllByText(RECEIVER)).toHaveLength(3);
    const transferCells = screen.getAllByTestId("token-transfer");
    expect(transferCells).toHaveLength(3);
    expect(transferCells[0].getAttribute("data-indexer-count")).toBe("1");
    expect(transferCells[0].getAttribute("data-address")).toBe(RECEIVER);
  });

  it("shows desktop and mobile skeletons while batched summaries are loading without firing per-row REST calls", () => {
    mockUseMediaQuery.mockReturnValue(false);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockHasFreshPrunedWatermark.mockReturnValue(true);
    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
    });

    const {unmount} = renderTable(
      <UserTransactionsTable versions={[300, 299, 298]} />,
    );

    expect(mockUseGetTransaction).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("row-skeleton")).toHaveLength(3);
    unmount();

    mockUseMediaQuery.mockReturnValue(true);
    renderTable(<UserTransactionsTable versions={[300, 299]} />);
    expect(mockUseGetTransaction).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("card-skeleton")).toHaveLength(2);
  });

  it("falls back to useGetTransaction ONLY for versions omitted from batched summaries", () => {
    mockUseMediaQuery.mockReturnValue(false);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockHasFreshPrunedWatermark.mockReturnValue(false);

    const summaries = new Map<number, UserTransactionSummary>([
      [401, makeSummary(401)],
      [402, makeSummary(402)],
    ]);
    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: summaries,
      isPending: false,
      isError: false,
    });
    mockUseGetTransaction.mockReturnValue({
      data: makeSummary(403).transaction,
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderTable(<UserTransactionsTable versions={[401, 402, 403]} />);

    // Only omitted version 403 falls back to REST; single fallback skips ledgerInfo watermark seed.
    expect(mockUseGetTransaction).toHaveBeenCalledTimes(1);
    expect(mockUseGetTransaction).toHaveBeenCalledWith("403");
    expect(mockGetLedgerInfo).not.toHaveBeenCalled();
  });

  it("seeds watermark and falls back to per-row REST when GraphQL summaries fail", () => {
    mockUseMediaQuery.mockReturnValue(false);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockHasFreshPrunedWatermark.mockReturnValue(false);
    mockGetLedgerInfo.mockResolvedValue({oldest_ledger_version: "1"});
    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
    });
    mockUseGetTransaction.mockReturnValue({
      data: makeSummary(501).transaction,
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderTable(<UserTransactionsTable versions={[501, 502]} />);

    expect(mockGetLedgerInfo).toHaveBeenCalledTimes(1);
  });

  it("falls back to per-row REST on networks without GraphQL support", () => {
    mockUseMediaQuery.mockReturnValue(false);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(false);
    mockHasFreshPrunedWatermark.mockReturnValue(true);
    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
    });
    mockUseGetTransaction.mockReturnValue({
      data: makeSummary(601).transaction,
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderTable(<UserTransactionsTable versions={[601, 602]} />);

    expect(mockUseGetTransaction).toHaveBeenCalledTimes(2);
    expect(mockUseGetTransaction).toHaveBeenCalledWith("601");
    expect(mockUseGetTransaction).toHaveBeenCalledWith("602");
  });

  it("renders mobile cards from batched summaries and opens TransactionDetailDialog with zero REST calls", () => {
    mockUseMediaQuery.mockReturnValue(true);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockHasFreshPrunedWatermark.mockReturnValue(true);

    const summaries = new Map<number, UserTransactionSummary>([
      [701, makeSummary(701)],
    ]);
    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: summaries,
      isPending: false,
      isError: false,
    });

    renderTable(<UserTransactionsTable versions={[701]} address={RECEIVER} />);

    expect(mockUseGetTransaction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("701"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/View Full Details/i)).toBeTruthy();
    expect(screen.getByText(RECEIVER)).toBeTruthy();
  });

  it("falls back to UserTransactionCard on mobile for versions omitted from summaries", () => {
    mockUseMediaQuery.mockReturnValue(true);
    mockUseGetIsGraphqlClientSupported.mockReturnValue(true);
    mockHasFreshPrunedWatermark.mockReturnValue(true);

    mockUseGetUserTransactionSummaries.mockReturnValue({
      data: new Map<number, UserTransactionSummary>([[801, makeSummary(801)]]),
      isPending: false,
      isError: false,
    });
    mockUseGetTransaction.mockReturnValue({
      data: makeSummary(802).transaction,
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderTable(
      <UserTransactionsTable versions={[801, 802]} address={RECEIVER} />,
    );

    expect(mockUseGetTransaction).toHaveBeenCalledTimes(1);
    expect(mockUseGetTransaction).toHaveBeenCalledWith("802");
  });
});
