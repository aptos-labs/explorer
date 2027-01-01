// Covers FEAT-PERF-001 — immutable staleTime, network-scoped queryKeys, and bounded blocks concurrency
import {QueryClient} from "@tanstack/react-query";
import {describe, expect, it, vi} from "vitest";
import {
  accountModulesQueryOptions,
  accountResourceQueryOptions,
  accountTransactionsQueryOptions,
  BLOCKS_QUERY_CONCURRENCY,
  blockQueryOptions,
  blocksQueryOptions,
  transactionQueryOptions,
  transactionsQueryOptions,
} from "./queries";

describe("immutable entity query options", () => {
  const client = {} as never;
  const network = "https://api.mainnet.aptoslabs.com/v1";

  it("caches committed transactions indefinitely while keeping pending transactions refreshable", () => {
    const opts = transactionQueryOptions("123", client, network);
    expect(opts.gcTime).toBe(24 * 60 * 60 * 1000);
    expect(opts.refetchOnWindowFocus).toBe(false);
    expect(opts.refetchOnReconnect).toBe(false);
    expect(opts.refetchOnMount).toBe(false);

    const staleTimeFn = opts.staleTime;
    expect(typeof staleTimeFn).toBe("function");
    if (typeof staleTimeFn === "function") {
      expect(
        staleTimeFn({state: {data: {type: "user_transaction"}}} as never),
      ).toBe(Number.POSITIVE_INFINITY);
      expect(
        staleTimeFn({state: {data: {type: "pending_transaction"}}} as never),
      ).toBe(5 * 1000);
    }
  });

  it("caches finalized blocks indefinitely", () => {
    const opts = blockQueryOptions("100", client, network);
    expect(opts.staleTime).toBe(Number.POSITIVE_INFINITY);
    expect(opts.gcTime).toBe(24 * 60 * 60 * 1000);
    expect(opts.refetchOnWindowFocus).toBe(false);
    expect(opts.refetchOnReconnect).toBe(false);
    expect(opts.refetchOnMount).toBe(false);
  });

  it("uses Infinity staleTime for historical ledgerVersion resources and 5 min for latest", () => {
    const latest = accountResourceQueryOptions(
      "0x1",
      "0x1::account::Account",
      client,
      network,
    );
    expect(latest.staleTime).toBe(5 * 60 * 1000);

    const historical = accountResourceQueryOptions(
      "0x1",
      "0x1::account::Account",
      client,
      network,
      42,
    );
    expect(historical.staleTime).toBe(Number.POSITIVE_INFINITY);
    expect(historical.gcTime).toBe(24 * 60 * 60 * 1000);

    // Ensure QueryClient accepts these options cleanly
    const qc = new QueryClient();
    expect(qc.getQueryData(historical.queryKey)).toBeUndefined();
  });

  it("scopes transactions, blocks, account modules, and account transactions keys by networkKey", () => {
    const mainnet = "https://api.mainnet.aptoslabs.com/v1";
    const testnet = "https://api.testnet.aptoslabs.com/v1";

    expect(transactionsQueryOptions(client, mainnet).queryKey).toEqual([
      "transactions",
      "latest",
      mainnet,
    ]);
    expect(transactionsQueryOptions(client, mainnet).queryKey).not.toEqual(
      transactionsQueryOptions(client, testnet).queryKey,
    );

    expect(blocksQueryOptions(client, 500, mainnet).queryKey).toEqual([
      "blocks",
      500,
      mainnet,
    ]);
    expect(accountModulesQueryOptions("0x1", client, mainnet).queryKey).toEqual(
      ["accountModules", "0x1", mainnet],
    );
    expect(
      accountTransactionsQueryOptions("0x1", client, mainnet).queryKey,
    ).toEqual(["accountTransactions", "0x1", mainnet]);
  });

  it("bounds blocksQueryOptions concurrency instead of firing all 20 heights simultaneously", async () => {
    let active = 0;
    let peakActive = 0;
    const getBlockByHeight = vi
      .fn()
      .mockImplementation(async ({blockHeight}) => {
        active += 1;
        peakActive = Math.max(peakActive, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active -= 1;
        return {block_height: String(blockHeight)};
      });

    const mockClient = {getBlockByHeight} as never;
    const opts = blocksQueryOptions(mockClient, 100, network);
    const result = await opts.queryFn?.({} as never);

    expect(getBlockByHeight).toHaveBeenCalledTimes(20);
    expect(peakActive).toBeLessThanOrEqual(BLOCKS_QUERY_CONCURRENCY);
    expect(peakActive).toBeGreaterThan(1);
    expect(result).toHaveLength(20);
  });
});
