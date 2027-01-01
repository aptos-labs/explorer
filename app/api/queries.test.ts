// Covers FEAT-PERF-001 — immutable staleTime for committed transactions, blocks, and versioned resources
import {QueryClient} from "@tanstack/react-query";
import {describe, expect, it} from "vitest";
import {
  accountResourceQueryOptions,
  blockQueryOptions,
  transactionQueryOptions,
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
});
