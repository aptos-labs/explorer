// Covers FEAT-ACCOUNT-015 — Split core Account Analytics query, progressive pagination, lazy sub-tab enrichment, AbortController cancellation, and error recovery
import {QueryClient} from "@tanstack/react-query";
import {afterEach, describe, expect, it, vi} from "vitest";
import {emitRateLimit} from "../../context/rate-limit/rateLimitEvents";
import {
  type AbortableIndexerClient,
  accountAnalyticsGasChunkQueryOptions,
  accountAnalyticsTransfersChunkQueryOptions,
  accountTransactionHeatmapInfiniteQueryOptions,
  buildAnalyticsCorePageQuery,
  buildAnalyticsGasFeesQuery,
  buildAnalyticsTransfersQuery,
  executeAbortableIndexerQuery,
  extractCounterpartiesFromActivities,
  fetchAccountAnalyticsCorePage,
  fetchAccountAnalyticsGasChunk,
  fetchAccountAnalyticsTransfersChunk,
  flattenAccountAnalyticsPages,
  HEATMAP_GC_TIME,
  HEATMAP_STALE_TIME,
  parseIndexerTimestampMs,
  shouldRefetchAnalyticsOnMount,
} from "./useGetAccountTransactionHeatmap";

vi.mock("../../context/rate-limit/rateLimitEvents", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../context/rate-limit/rateLimitEvents")
    >();
  return {
    ...actual,
    emitRateLimit: vi.fn(),
  };
});

function makeCoreRow(
  version: number,
  timestamp: string | null,
  extra?: {
    sender?: string;
    entry_function_id_str?: string;
    entry_function_contract_address?: string | null;
    entry_function_module_name?: string | null;
    entry_function_function_name?: string | null;
  },
) {
  return {
    transaction_version: version,
    user_transaction:
      timestamp === null
        ? null
        : {
            timestamp,
            ...extra,
          },
  };
}

describe("FEAT-ACCOUNT-015 — parseIndexerTimestampMs", () => {
  it("parses naive ISO indexer timestamps as UTC", () => {
    expect(parseIndexerTimestampMs("2026-12-29T13:55:14.350788")).toBe(
      Date.parse("2026-12-29T13:55:14.350Z"),
    );
  });

  it("preserves explicit timezone offsets and Z suffix", () => {
    expect(parseIndexerTimestampMs("2026-06-15T08:00:00Z")).toBe(
      Date.parse("2026-06-15T08:00:00Z"),
    );
    expect(parseIndexerTimestampMs("2026-06-15T10:00:00+02:00")).toBe(
      Date.parse("2026-06-15T08:00:00Z"),
    );
  });

  it("handles microsecond, millisecond, and second digit strings", () => {
    expect(parseIndexerTimestampMs("1700000000000000")).toBe(1700000000000);
    expect(parseIndexerTimestampMs("1700000000000")).toBe(1700000000000);
    expect(parseIndexerTimestampMs("1700000000")).toBe(1700000000000);
  });

  it("returns null for empty, null, or invalid values", () => {
    expect(parseIndexerTimestampMs(null)).toBeNull();
    expect(parseIndexerTimestampMs(undefined)).toBeNull();
    expect(parseIndexerTimestampMs("")).toBeNull();
    expect(parseIndexerTimestampMs("not-a-date")).toBeNull();
    expect(parseIndexerTimestampMs("0")).toBeNull();
  });
});

describe("FEAT-ACCOUNT-015 — Split GraphQL query builders", () => {
  it("builds a lightweight core page query WITHOUT fungible_asset_activities or offset", () => {
    const initialQuery = buildAnalyticsCorePageQuery(false);
    expect(initialQuery).toContain("$address: String!, $limit: Int!");
    expect(initialQuery).not.toContain("$cursor");
    expect(initialQuery).not.toContain("fungible_asset_activities");
    expect(initialQuery).not.toContain("offset:");
    expect(initialQuery).toContain("account_transactions");
    expect(initialQuery).toContain("user_transaction");

    const nextQuery = buildAnalyticsCorePageQuery(true);
    expect(nextQuery).toContain("$cursor: bigint!");
    expect(nextQuery).toContain("transaction_version: {_lt: $cursor}");
    expect(nextQuery).not.toContain("fungible_asset_activities");
  });

  it("builds gas-only _in query filtering is_gas_fee: true", () => {
    const gasQuery = buildAnalyticsGasFeesQuery();
    expect(gasQuery).toContain("transaction_version: {_in: $versions}");
    expect(gasQuery).toContain("is_gas_fee: {_eq: true}");
    expect(gasQuery).toContain("gas_fee_payer_address");
  });

  it("builds aliased non-gas transfer query for counterparty enrichment", () => {
    const transferQuery = buildAnalyticsTransfersQuery(3);
    expect(transferQuery).toContain("$v0: [bigint!]!");
    expect(transferQuery).toContain("$v2: [bigint!]!");
    expect(transferQuery).toContain("c0: fungible_asset_activities");
    expect(transferQuery).toContain("c2: fungible_asset_activities");
    expect(transferQuery).toContain("is_gas_fee: {_eq: false}");
  });
});

describe("FEAT-ACCOUNT-015 — executeAbortableIndexerQuery (AbortController & rate limits)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("passes real AbortController signal and Authorization Bearer header to fetch when client has indexer URL", async () => {
    let capturedSignal: AbortSignal | null | undefined;
    let capturedHeaders: Record<string, string> | undefined;
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedSignal = init?.signal;
        capturedHeaders = init?.headers as Record<string, string>;
        return new Response(
          JSON.stringify({data: {account_transactions: []}}),
          {status: 200, headers: {"content-type": "application/json"}},
        );
      },
    ) as unknown as typeof fetch;

    const client: AbortableIndexerClient = {
      queryIndexer: vi.fn(),
      config: {
        indexer: "https://api.mainnet.aptoslabs.com/v1/graphql",
        clientConfig: {API_KEY: "AG-test-key"},
      },
    };

    const data = await executeAbortableIndexerQuery<{
      account_transactions: unknown[];
    }>(client, "query Test { __typename }", {}, {fetcher, timeoutMs: 5_000});

    expect(data).toEqual({account_transactions: []});
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(client.queryIndexer).not.toHaveBeenCalled();
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedHeaders?.Authorization).toBe("Bearer AG-test-key");
  });

  it("aborts the underlying fetch request when timeoutMs elapses and throws TimeoutError", async () => {
    let aborted = false;
    const fetcher = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(init.signal?.reason ?? new Error("aborted"));
          });
        }),
    ) as unknown as typeof fetch;

    const client: AbortableIndexerClient = {
      queryIndexer: vi.fn(),
      config: {indexer: "https://api.mainnet.aptoslabs.com/v1/graphql"},
    };

    await expect(
      executeAbortableIndexerQuery(
        client,
        "query Slow { __typename }",
        {},
        {fetcher, timeoutMs: 20},
      ),
    ).rejects.toMatchObject({name: "TimeoutError"});
    expect(aborted).toBe(true);
  });

  it("aborts the underlying fetch request immediately when external AbortSignal fires", async () => {
    let aborted = false;
    const externalController = new AbortController();
    const fetcher = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(init.signal?.reason ?? new Error("aborted"));
          });
        }),
    ) as unknown as typeof fetch;

    const client: AbortableIndexerClient = {
      queryIndexer: vi.fn(),
      config: {indexer: "https://api.mainnet.aptoslabs.com/v1/graphql"},
    };

    const pending = executeAbortableIndexerQuery(
      client,
      "query Cancelled { __typename }",
      {},
      {fetcher, signal: externalController.signal, timeoutMs: 5_000},
    );
    externalController.abort(new DOMException("Unmounted", "AbortError"));

    await expect(pending).rejects.toMatchObject({name: "AbortError"});
    expect(aborted).toBe(true);
  });

  it("emits rate limit and attaches status 429 on HTTP 429 or GraphQL rate-limit error", async () => {
    const fetcher429 = vi.fn(
      async () =>
        new Response('{"errors":[{"message":"Rate limit exceeded"}]}', {
          status: 429,
          headers: {"Retry-After": "10"},
        }),
    ) as unknown as typeof fetch;

    const client: AbortableIndexerClient = {
      queryIndexer: vi.fn(),
      config: {indexer: "https://api.mainnet.aptoslabs.com/v1/graphql"},
    };

    await expect(
      executeAbortableIndexerQuery(
        client,
        "query RateLimited { __typename }",
        {},
        {fetcher: fetcher429},
      ),
    ).rejects.toMatchObject({status: 429});
    expect(emitRateLimit).toHaveBeenCalledTimes(1);
  });
});

describe("FEAT-ACCOUNT-015 — fetchAccountAnalyticsCorePage & progressive pagination", () => {
  const addr =
    "0x0000000000000000000000000000000000000000000000000000000000000001";
  const contractAddr =
    "0x000000000000000000000000000000000000000000000000000000000000000c";

  it("fetches 1 lightweight page, tracks rawRowCount for non-user txns, and parses entry functions", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({
      account_transactions: [
        makeCoreRow(105, "2026-12-28T10:00:00", {
          sender: addr,
          entry_function_id_str: `${contractAddr}::router::swap`,
          entry_function_contract_address: contractAddr,
          entry_function_module_name: "router",
          entry_function_function_name: "swap",
        }),
        makeCoreRow(104, "2026-12-27T10:00:00", {
          sender: addr,
          entry_function_id_str: `${contractAddr}::bridge::deliver`,
          entry_function_contract_address: null,
          entry_function_module_name: null,
          entry_function_function_name: null,
        }),
        makeCoreRow(103, null), // non-user txn skipped gracefully
      ],
    });
    const client = {queryIndexer} as unknown as AbortableIndexerClient;

    const page = await fetchAccountAnalyticsCorePage(client, addr, {
      pageSize: 10,
    });

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(page.rawRowCount).toBe(3);
    expect(page.lowestVersion).toBe(103);
    expect(page.reachedEnd).toBe(true);
    expect(page.transactions).toHaveLength(2);
    expect(page.transactions[0]).toMatchObject({
      version: 105,
      contractAddress: contractAddr,
      moduleName: "router",
      functionName: "swap",
    });
    expect(page.transactions[1]).toMatchObject({
      version: 104,
      contractAddress: contractAddr,
      moduleName: "bridge",
      functionName: "deliver",
    });
  });

  it("stops after 1 page on system/validator accounts with 0 user transactions while recording sampledRawRows", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({
      account_transactions: [makeCoreRow(500, null), makeCoreRow(499, null)],
    });
    const client = {queryIndexer} as unknown as AbortableIndexerClient;

    const page = await fetchAccountAnalyticsCorePage(client, addr, {
      pageSize: 2,
    });
    const flat = flattenAccountAnalyticsPages([page], {maxPages: 10});

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(flat.transactions).toEqual([]);
    expect(flat.sampledRawRows).toBe(2);
    expect(flat.hasMore).toBe(true);
    expect(flat.isTruncated).toBe(true);
  });

  it("flattens progressive pages, deduplicates across boundaries, preserves immutable pageVersionChunks, and enforces cap", () => {
    const p0 = {
      transactions: [
        {version: 200, timestampMs: 2000},
        {version: 199, timestampMs: 1990},
      ],
      rawRowCount: 2,
      lowestVersion: 199,
      reachedEnd: false,
    };
    const p1 = {
      transactions: [
        {version: 199, timestampMs: 1990}, // boundary duplicate
        {version: 198, timestampMs: 1980},
      ],
      rawRowCount: 2,
      lowestVersion: 198,
      reachedEnd: false,
    };

    const flattened = flattenAccountAnalyticsPages([p0, p1], {
      maxPages: 2,
      maxTransactions: 4,
    });
    expect(flattened.transactions.map((t) => t.version)).toEqual([
      200, 199, 198,
    ]);
    expect(flattened.sampledRawRows).toBe(4);
    expect(flattened.pagesLoaded).toBe(2);
    expect(flattened.hasMore).toBe(false); // capped at maxPages=2
    expect(flattened.isTruncated).toBe(true);
    expect(flattened.pageVersionChunks).toEqual([[200, 199], [198]]);
  });

  it("configures infiniteQueryOptions with retry=false, 10m staleTime, 1h gcTime, and error-recovery refetchOnMount", async () => {
    const queryIndexer = vi.fn(
      async (req: {query: {variables?: {cursor?: number}}}) => {
        if (req.query.variables?.cursor === undefined) {
          return {
            account_transactions: Array.from({length: 100}, (_, i) =>
              makeCoreRow(1000 - i, "2026-12-29T12:00:00"),
            ),
          };
        }
        return {
          account_transactions: [makeCoreRow(850, "2026-12-28T12:00:00")],
        };
      },
    );
    const client = {queryIndexer} as unknown as AbortableIndexerClient;

    const disabledOpts = accountTransactionHeatmapInfiniteQueryOptions(
      undefined,
      client,
      "mainnet",
      true,
    );
    expect(disabledOpts.enabled).toBe(false);

    const opts = accountTransactionHeatmapInfiniteQueryOptions(
      addr,
      client,
      "https://api.mainnet.aptoslabs.com/v1",
      true,
    );
    expect(opts.enabled).toBe(true);
    expect(opts.queryKey).toEqual([
      "accountTransactionHeatmap",
      addr,
      "https://api.mainnet.aptoslabs.com/v1",
    ]);
    expect(opts.staleTime).toBe(HEATMAP_STALE_TIME);
    expect(opts.gcTime).toBe(HEATMAP_GC_TIME);
    expect(opts.retry).toBe(false);
    expect(opts.refetchOnWindowFocus).toBe(false);
    expect(opts.refetchOnReconnect).toBe(false);
    expect(shouldRefetchAnalyticsOnMount({state: {status: "error"}})).toBe(
      true,
    );
    expect(shouldRefetchAnalyticsOnMount({state: {status: "success"}})).toBe(
      false,
    );

    const queryClient = new QueryClient();
    const initial = await queryClient.fetchInfiniteQuery(opts);
    expect(initial.pages).toHaveLength(1);
    expect(queryIndexer).toHaveBeenCalledTimes(1);

    // Calling fetchInfiniteQuery again within staleTime hits cache (0 extra queries)
    await queryClient.fetchInfiniteQuery(opts);
    expect(queryIndexer).toHaveBeenCalledTimes(1);

    // Fetch next progressive page using keyset cursor = lowest version from page 0 (901)
    const nextCursor = opts.getNextPageParam(
      initial.pages[0],
      initial.pages,
      undefined,
      [undefined],
    );
    expect(nextCursor).toBe(901);

    // Multi-page fetch walks keyset cursors across pages
    const expandedClient = new QueryClient();
    const expanded = await expandedClient.fetchInfiniteQuery({
      ...opts,
      pages: 2,
    });
    expect(expanded.pages).toHaveLength(2);
    expect(queryIndexer).toHaveBeenCalledTimes(3);
    expect(queryIndexer.mock.calls[2][0].query.variables).toMatchObject({
      address: addr,
      limit: 100,
      cursor: 901,
    });
  });
});

describe("FEAT-ACCOUNT-015 — Lazy Gas & Counterparty enrichment chunks", () => {
  const selfAddr =
    "0x000000000000000000000000000000000000000000000000000000000000000a";
  const otherAddr =
    "0x000000000000000000000000000000000000000000000000000000000000000b";
  const contractAddr =
    "0x000000000000000000000000000000000000000000000000000000000000000c";

  it("fetches and caches gas fees per version chunk distinguishing self-paid vs external gas", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({
      fungible_asset_activities: [
        {
          transaction_version: 500,
          owner_address: selfAddr,
          amount: "32100",
          gas_fee_payer_address: null,
        },
        {
          transaction_version: 499,
          owner_address: otherAddr,
          amount: "45000",
          gas_fee_payer_address: otherAddr,
        },
      ],
    });
    const client = {queryIndexer} as unknown as AbortableIndexerClient;
    const senderMap = new Map<number, string | undefined>([
      [500, selfAddr],
      [499, otherAddr],
    ]);

    const gasMap = await fetchAccountAnalyticsGasChunk(
      client,
      selfAddr,
      [500, 499],
      senderMap,
    );

    expect(gasMap).toEqual({
      500: {gasFeeOctas: 32100, txGasFeeOctas: 32100},
      499: {gasFeeOctas: 0, txGasFeeOctas: 45000},
    });

    const opts = accountAnalyticsGasChunkQueryOptions(
      selfAddr,
      client,
      "mainnet",
      [500, 499],
      senderMap,
      true,
    );
    expect(opts.retry).toBe(false);
    expect(opts.staleTime).toBe(HEATMAP_STALE_TIME);
    expect(opts.gcTime).toBe(HEATMAP_GC_TIME);

    const qc = new QueryClient();
    const first = await qc.ensureQueryData(opts);
    const second = await qc.ensureQueryData(opts);
    expect(second).toBe(first);
    expect(queryIndexer).toHaveBeenCalledTimes(2); // 1 direct + 1 cached via QueryClient
  });

  it("derives immediate baseline counterparties and enriches directional transfers from chunked _in queries", async () => {
    // Baseline without transfer rows: external sender -> in; self-sent contract call -> interaction
    expect(
      extractCounterpartiesFromActivities(selfAddr, otherAddr, contractAddr),
    ).toEqual([{address: otherAddr, direction: "in"}]);
    expect(
      extractCounterpartiesFromActivities(selfAddr, selfAddr, contractAddr),
    ).toEqual([{address: contractAddr, direction: "interaction"}]);

    // Chunked transfer fetch across >10 versions batches aliases in 1 HTTP call
    const versions = Array.from({length: 12}, (_, i) => 600 - i);
    const queryIndexer = vi.fn().mockResolvedValue({
      c0: [
        {
          transaction_version: 600,
          owner_address: selfAddr,
          type: "0x1::fungible_asset::Withdraw",
        },
        {
          transaction_version: 600,
          owner_address: otherAddr,
          type: "0x1::fungible_asset::Deposit",
        },
      ],
      c1: [
        {
          transaction_version: 589,
          owner_address: otherAddr,
          type: "0x1::fungible_asset::Withdraw",
        },
      ],
    });
    const client = {queryIndexer} as unknown as AbortableIndexerClient;

    const transfers = await fetchAccountAnalyticsTransfersChunk(
      client,
      versions,
    );
    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(
      extractCounterpartiesFromActivities(
        selfAddr,
        selfAddr,
        contractAddr,
        transfers[600],
      ),
    ).toEqual([{address: otherAddr, direction: "out"}]);

    const opts = accountAnalyticsTransfersChunkQueryOptions(
      selfAddr,
      client,
      "mainnet",
      versions,
      true,
    );
    expect(opts.retry).toBe(false);
    expect(opts.staleTime).toBe(HEATMAP_STALE_TIME);
  });
});
