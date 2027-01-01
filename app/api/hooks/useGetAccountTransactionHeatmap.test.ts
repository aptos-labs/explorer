// Covers FEAT-ACCOUNT-015 — Account Analytics Transaction Heatmap data fetching & caching
import {QueryClient} from "@tanstack/react-query";
import {describe, expect, it, vi} from "vitest";
import type {IndexerQueryable} from "../indexerTransaction";
import {
  accountTransactionHeatmapQueryOptions,
  buildHeatmapBatchQuery,
  fetchAccountTransactionHeatmap,
  HEATMAP_GC_TIME,
  HEATMAP_STALE_TIME,
  parseIndexerTimestampMs,
} from "./useGetAccountTransactionHeatmap";

function makeRow(version: number, timestamp: string | null) {
  return {
    transaction_version: version,
    user_transaction: timestamp === null ? null : {timestamp},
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

describe("FEAT-ACCOUNT-015 — buildHeatmapBatchQuery", () => {
  it("builds initial batch query without cursor variable", () => {
    const query = buildHeatmapBatchQuery(3, false);
    expect(query).toContain("$address: String!, $limit: Int!");
    expect(query).not.toContain("$cursor");
    expect(query).toContain("p0: account_transactions");
    expect(query).toContain("p1: account_transactions");
    expect(query).toContain("p2: account_transactions");
    expect(query).toContain("offset: 200");
  });

  it("includes keyset cursor predicate on subsequent batches", () => {
    const query = buildHeatmapBatchQuery(2, true);
    expect(query).toContain("$cursor: bigint!");
    expect(query).toContain("transaction_version: {_lt: $cursor}");
  });
});

describe("FEAT-ACCOUNT-015 — fetchAccountTransactionHeatmap", () => {
  const addr =
    "0x0000000000000000000000000000000000000000000000000000000000000001";

  it("stops early and marks isTruncated=false when account has fewer rows than one page", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({
      p0: [
        makeRow(105, "2026-12-28T10:00:00"),
        makeRow(104, "2026-12-27T10:00:00"),
        makeRow(103, null), // non-user txn skipped gracefully
      ],
      p1: [],
    });
    const client = {queryIndexer} as unknown as IndexerQueryable;

    const result = await fetchAccountTransactionHeatmap(client, addr, {
      maxBatches: 3,
      pagesPerBatch: 2,
      pageSize: 10,
    });

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(result.isTruncated).toBe(false);
    expect(result.isPartialError).toBe(false);
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0].version).toBe(105);
  });

  it("paginates with keyset cursor, deduplicates versions, and marks isTruncated=true at cap", async () => {
    const queryIndexer = vi
      .fn()
      .mockResolvedValueOnce({
        p0: [
          makeRow(200, "2026-12-29T12:00:00"),
          makeRow(199, "2026-12-29T11:00:00"),
        ],
        p1: [
          makeRow(199, "2026-12-29T11:00:00"), // duplicate across page boundary
          makeRow(198, "2026-12-28T10:00:00"),
        ],
      })
      .mockResolvedValueOnce({
        p0: [
          makeRow(197, "2026-12-27T10:00:00"),
          makeRow(196, "2026-12-26T10:00:00"),
        ],
        p1: [
          makeRow(195, "2026-12-25T10:00:00"),
          makeRow(194, "2026-12-24T10:00:00"),
        ],
      });
    const client = {queryIndexer} as unknown as IndexerQueryable;

    const result = await fetchAccountTransactionHeatmap(client, addr, {
      maxBatches: 2,
      pagesPerBatch: 2,
      pageSize: 2,
    });

    expect(queryIndexer).toHaveBeenCalledTimes(2);
    // Second call uses lowest version from batch 0 as cursor
    expect(queryIndexer.mock.calls[1][0].query.variables).toMatchObject({
      address: addr,
      limit: 2,
      cursor: 198,
    });
    expect(result.transactions.map((t) => t.version)).toEqual([
      200, 199, 198, 197, 196, 195, 194,
    ]);
    expect(result.isTruncated).toBe(true);
    expect(result.isPartialError).toBe(false);
    expect(result.maxTransactions).toBe(8);
  });

  it("throws when the first batch fails", async () => {
    const queryIndexer = vi.fn().mockRejectedValue(new Error("Network error"));
    const client = {queryIndexer} as unknown as IndexerQueryable;

    await expect(
      fetchAccountTransactionHeatmap(client, addr, {
        maxBatches: 2,
        pagesPerBatch: 2,
        pageSize: 2,
      }),
    ).rejects.toThrow("Network error");
  });

  it("degrades gracefully with partial data if a later batch fails", async () => {
    const queryIndexer = vi
      .fn()
      .mockResolvedValueOnce({
        p0: [
          makeRow(50, "2026-12-29T12:00:00"),
          makeRow(49, "2026-12-28T12:00:00"),
        ],
        p1: [
          makeRow(48, "2026-12-27T12:00:00"),
          makeRow(47, "2026-12-26T12:00:00"),
        ],
      })
      .mockRejectedValueOnce(new Error("HTTP 429"));
    const client = {queryIndexer} as unknown as IndexerQueryable;

    const result = await fetchAccountTransactionHeatmap(client, addr, {
      maxBatches: 2,
      pagesPerBatch: 2,
      pageSize: 2,
    });

    expect(result.transactions).toHaveLength(4);
    expect(result.isTruncated).toBe(true);
    expect(result.isPartialError).toBe(true);
  });

  it("returns empty array when account has zero transactions", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({p0: []});
    const client = {queryIndexer} as unknown as IndexerQueryable;

    const result = await fetchAccountTransactionHeatmap(client, addr, {
      maxBatches: 2,
      pagesPerBatch: 2,
      pageSize: 10,
    });

    expect(result.transactions).toEqual([]);
    expect(result.isTruncated).toBe(false);
    expect(result.isPartialError).toBe(false);
  });

  it("rejects immediately when AbortSignal is already aborted without poisoning cache", async () => {
    const controller = new AbortController();
    controller.abort();
    const queryIndexer = vi.fn();
    const client = {queryIndexer} as unknown as IndexerQueryable;

    await expect(
      fetchAccountTransactionHeatmap(client, addr, {
        signal: controller.signal,
      }),
    ).rejects.toThrow();

    expect(queryIndexer).not.toHaveBeenCalled();
  });

  it("rejects when AbortSignal fires mid-pagination instead of returning partial data", async () => {
    const controller = new AbortController();
    const queryIndexer = vi.fn().mockImplementationOnce(async () => {
      controller.abort();
      return {
        p0: [makeRow(50, "2026-12-29T12:00:00")],
        p1: [makeRow(49, "2026-12-28T12:00:00")],
      };
    });
    const client = {queryIndexer} as unknown as IndexerQueryable;

    await expect(
      fetchAccountTransactionHeatmap(client, addr, {
        signal: controller.signal,
        maxBatches: 2,
        pagesPerBatch: 2,
        pageSize: 1,
      }),
    ).rejects.toThrow();

    expect(queryIndexer).toHaveBeenCalledTimes(1);
  });

  it("builds React Query options with stable queryKey, enabled guard, and analytics cache policy", () => {
    const queryIndexer = vi.fn().mockResolvedValue({p0: []});
    const client = {queryIndexer} as unknown as IndexerQueryable;

    const disabledOpts = accountTransactionHeatmapQueryOptions(
      undefined,
      client,
      "mainnet",
      true,
    );
    expect(disabledOpts.enabled).toBe(false);

    const enabledOpts = accountTransactionHeatmapQueryOptions(
      addr,
      client,
      "mainnet",
      true,
    );
    expect(enabledOpts.enabled).toBe(true);
    expect(enabledOpts.queryKey).toEqual([
      "accountTransactionHeatmap",
      addr,
      "mainnet",
    ]);
    expect(enabledOpts.staleTime).toBe(HEATMAP_STALE_TIME);
    expect(enabledOpts.gcTime).toBe(HEATMAP_GC_TIME);
    expect(enabledOpts.staleTime).toBe(10 * 60 * 1000);
    expect(enabledOpts.gcTime).toBe(60 * 60 * 1000);
    expect(enabledOpts.refetchOnWindowFocus).toBe(false);
    expect(enabledOpts.refetchOnReconnect).toBe(false);
    expect(enabledOpts.refetchOnMount).toBe(false);
  });

  it("serves cached heatmap data without re-querying across repeated reads and isolates per network", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({
      p0: [makeRow(300, "2026-12-29T12:00:00")],
      p1: [],
    });
    const client = {queryIndexer} as unknown as IndexerQueryable;
    const queryClient = new QueryClient();

    const mainnetOpts = accountTransactionHeatmapQueryOptions(
      addr,
      client,
      "https://api.mainnet.aptoslabs.com/v1",
      true,
    );

    const first = await queryClient.ensureQueryData(mainnetOpts);
    const second = await queryClient.ensureQueryData(mainnetOpts);

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(first.transactions).toHaveLength(1);

    // Different network uses a separate cache key
    const testnetOpts = accountTransactionHeatmapQueryOptions(
      addr,
      client,
      "https://api.testnet.aptoslabs.com/v1",
      true,
    );
    await queryClient.ensureQueryData(testnetOpts);
    expect(queryIndexer).toHaveBeenCalledTimes(2);
  });

  it("extracts entry functions, account/tx gas fees, and directional counterparties", async () => {
    const otherAddr =
      "0x000000000000000000000000000000000000000000000000000000000000000b";
    const contractAddr =
      "0x000000000000000000000000000000000000000000000000000000000000000c";

    const queryIndexer = vi.fn().mockResolvedValue({
      p0: [
        {
          transaction_version: 500,
          user_transaction: {
            timestamp: "2026-12-29T12:00:00",
            sender: addr,
            entry_function_id_str: `${contractAddr}::router::swap`,
            entry_function_contract_address: contractAddr,
            entry_function_module_name: "router",
            entry_function_function_name: "swap",
          },
          fungible_asset_activities: [
            {
              owner_address: addr,
              is_gas_fee: true,
              amount: "32100",
              type: "0x1::aptos_coin::GasFeeEvent",
              gas_fee_payer_address: null,
            },
            {
              owner_address: addr,
              is_gas_fee: false,
              amount: "1000",
              type: "0x1::fungible_asset::Withdraw",
              gas_fee_payer_address: null,
            },
            {
              owner_address: otherAddr,
              is_gas_fee: false,
              amount: "1000",
              type: "0x1::fungible_asset::Deposit",
              gas_fee_payer_address: null,
            },
          ],
        },
        {
          transaction_version: 499,
          user_transaction: {
            timestamp: "2026-12-28T12:00:00",
            sender: otherAddr,
            entry_function_id_str: `${contractAddr}::bridge::deliver`,
            entry_function_contract_address: null,
            entry_function_module_name: null,
            entry_function_function_name: null,
          },
          fungible_asset_activities: [
            {
              owner_address: otherAddr,
              is_gas_fee: true,
              amount: "45000",
              type: "0x1::aptos_coin::GasFeeEvent",
              gas_fee_payer_address: null,
            },
          ],
        },
      ],
      p1: [],
    });

    const client = {queryIndexer} as unknown as IndexerQueryable;
    const result = await fetchAccountTransactionHeatmap(client, addr, {
      maxBatches: 1,
      pagesPerBatch: 2,
      pageSize: 10,
    });

    expect(result.transactions).toHaveLength(2);
    const [txOut, txIn] = result.transactions;

    expect(txOut.contractAddress).toBe(contractAddr);
    expect(txOut.moduleName).toBe("router");
    expect(txOut.functionName).toBe("swap");
    expect(txOut.gasFeeOctas).toBe(32100);
    expect(txOut.txGasFeeOctas).toBe(32100);
    expect(txOut.counterparties).toEqual([
      {address: otherAddr, direction: "out"},
    ]);

    // Fallback entry function parsing + external sender counterparty + non-self gas payer
    expect(txIn.contractAddress).toBe(contractAddr);
    expect(txIn.moduleName).toBe("bridge");
    expect(txIn.functionName).toBe("deliver");
    expect(txIn.gasFeeOctas).toBeUndefined();
    expect(txIn.txGasFeeOctas).toBe(45000);
    expect(txIn.counterparties).toEqual([
      {address: otherAddr, direction: "in"},
    ]);
  });

  it("throws when batch 0 exceeds batchTimeoutMs and degrades gracefully when a later batch times out", async () => {
    const neverResolving = vi.fn(() => new Promise<never>(() => {}));
    const timeoutClient = {
      queryIndexer: neverResolving,
    } as unknown as IndexerQueryable;

    await expect(
      fetchAccountTransactionHeatmap(timeoutClient, addr, {
        maxBatches: 2,
        pagesPerBatch: 1,
        pageSize: 1,
        batchTimeoutMs: 25,
      }),
    ).rejects.toThrow(/timed out/i);

    const partialClient = {
      queryIndexer: vi
        .fn()
        .mockResolvedValueOnce({
          p0: [makeRow(500, "2026-12-29T12:00:00")],
        })
        .mockImplementationOnce(() => new Promise<never>(() => {})),
    } as unknown as IndexerQueryable;

    const partial = await fetchAccountTransactionHeatmap(partialClient, addr, {
      maxBatches: 2,
      pagesPerBatch: 1,
      pageSize: 1,
      batchTimeoutMs: 25,
      totalBudgetMs: 5_000,
    });
    expect(partial.transactions).toHaveLength(1);
    expect(partial.isTruncated).toBe(true);
    expect(partial.isPartialError).toBe(true);
  });

  it("stops follow-up batches cleanly once totalBudgetMs is exceeded", async () => {
    const queryIndexer = vi.fn().mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return {
        p0: [makeRow(700, "2026-12-29T12:00:00")],
      };
    });
    const client = {queryIndexer} as unknown as IndexerQueryable;

    const result = await fetchAccountTransactionHeatmap(client, addr, {
      maxBatches: 3,
      pagesPerBatch: 1,
      pageSize: 1,
      batchTimeoutMs: 5_000,
      totalBudgetMs: 15,
    });

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(result.transactions).toHaveLength(1);
    expect(result.isTruncated).toBe(true);
    expect(result.isPartialError).toBe(false);
  });

  it("propagates abort while a batch request is pending and supports batchTimeoutMs=0", async () => {
    const controller = new AbortController();
    const pendingClient = {
      queryIndexer: vi.fn(() => new Promise<never>(() => {})),
    } as unknown as IndexerQueryable;

    const promise = fetchAccountTransactionHeatmap(pendingClient, addr, {
      signal: controller.signal,
      maxBatches: 1,
      pagesPerBatch: 1,
      pageSize: 1,
      batchTimeoutMs: 5_000,
    });
    controller.abort(new Error("user cancelled"));
    await expect(promise).rejects.toThrow("user cancelled");

    const fastClient = {
      queryIndexer: vi.fn().mockResolvedValue({p0: []}),
    } as unknown as IndexerQueryable;
    const noTimeout = await fetchAccountTransactionHeatmap(fastClient, addr, {
      maxBatches: 1,
      pagesPerBatch: 1,
      pageSize: 1,
      batchTimeoutMs: 0,
      totalBudgetMs: 0,
    });
    expect(noTimeout.transactions).toEqual([]);
    expect(noTimeout.isTruncated).toBe(false);
  });
});
