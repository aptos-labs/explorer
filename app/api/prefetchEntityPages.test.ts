import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {networks} from "../lib/constants";
import {
  loadAccountPagePrefetch,
  loadBlockPageData,
  loadTransactionPagePrefetch,
  prefetchAccountPageData,
  prefetchTransactionPageData,
  tryStandardizeRouteAddress,
} from "./prefetchEntityPages";
import {ACCOUNT_LAYOUT_RESOURCE_TYPES} from "./queries";

function queryKeyName(opts: {queryKey: unknown}): string {
  const key = opts.queryKey;
  return Array.isArray(key) ? String(key[0]) : String(key);
}

describe("tryStandardizeRouteAddress", () => {
  it("returns a long-form address for hex inputs", () => {
    expect(tryStandardizeRouteAddress("0x1")).toBe(
      "0x0000000000000000000000000000000000000000000000000000000000000001",
    );
  });

  it("skips ANS names so loaders do not prefetch until resolution", () => {
    expect(tryStandardizeRouteAddress("alice.apt")).toBeUndefined();
  });

  it("returns undefined for empty input", () => {
    expect(tryStandardizeRouteAddress("")).toBeUndefined();
    expect(tryStandardizeRouteAddress(undefined)).toBeUndefined();
  });
});

describe("prefetchAccountPageData", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("no-ops during SSR when window is undefined", () => {
    vi.unstubAllGlobals();
    const queryClient = {
      prefetchQuery: vi.fn(() => Promise.resolve()),
    };

    prefetchAccountPageData({
      queryClient: queryClient as never,
      address: "0x1",
      client: {} as never,
      networkName: "mainnet",
      networkValue: "https://api.mainnet.aptoslabs.com/v1",
      tab: "transactions",
    });

    expect(queryClient.prefetchQuery).not.toHaveBeenCalled();
  });

  it("prefetches transactions without full resources on the default transactions tab", async () => {
    // Covers FEAT-ACCOUNT-013 — tab-aware layout-first prefetch order
    const calls: string[] = [];
    const queryClient = {
      prefetchQuery: vi.fn((opts: {queryKey: unknown}) => {
        calls.push(queryKeyName(opts));
        return Promise.resolve();
      }),
    };

    prefetchAccountPageData({
      queryClient: queryClient as never,
      address: "0x1",
      client: {} as never,
      networkName: "mainnet",
      networkValue: "https://api.mainnet.aptoslabs.com/v1",
      tab: "transactions",
    });

    const layoutCount = calls.filter(
      (name) => name === "accountResource",
    ).length;
    expect(layoutCount).toBe(ACCOUNT_LAYOUT_RESOURCE_TYPES.length);
    expect(calls).toContain("aptBalance");
    expect(calls).toContain("accountTxnCount");
    expect(calls).toContain("accountTxnVersions");
    expect(calls).not.toContain("accountResources");
    expect(calls).not.toContain("accountTransactionHeatmap");

    await Promise.resolve();
    expect(calls).not.toContain("accountResources");
  });

  it("schedules layout resources before full resources only on the resources tab", async () => {
    // Covers FEAT-ACCOUNT-013 — lazy full resources prefetch
    const calls: string[] = [];
    const queryClient = {
      prefetchQuery: vi.fn((opts: {queryKey: unknown}) => {
        calls.push(queryKeyName(opts));
        return Promise.resolve();
      }),
    };

    prefetchAccountPageData({
      queryClient: queryClient as never,
      address: "0x1",
      client: {} as never,
      networkName: "mainnet",
      networkValue: "https://api.mainnet.aptoslabs.com/v1",
      tab: "resources",
    });

    expect(calls).toContain("aptBalance");
    expect(calls).not.toContain("accountTxnCount");
    expect(calls).not.toContain("accountTxnVersions");
    expect(calls).not.toContain("accountResources");

    await vi.waitFor(() => {
      expect(calls).toContain("accountResources");
    });

    expect(calls.indexOf("accountResource")).toBeLessThan(
      calls.indexOf("accountResources"),
    );
  });

  it("skips both transactions and full resources on non-default tabs like coins", async () => {
    const calls: string[] = [];
    const queryClient = {
      prefetchQuery: vi.fn((opts: {queryKey: unknown}) => {
        calls.push(queryKeyName(opts));
        return Promise.resolve();
      }),
    };

    prefetchAccountPageData({
      queryClient: queryClient as never,
      address: "0x1",
      client: {} as never,
      networkName: "mainnet",
      networkValue: "https://api.mainnet.aptoslabs.com/v1",
      tab: "coins",
    });

    await Promise.resolve();
    expect(calls).toContain("accountResource");
    expect(calls).toContain("aptBalance");
    expect(calls).not.toContain("accountTxnCount");
    expect(calls).not.toContain("accountTxnVersions");
    expect(calls).not.toContain("accountResources");
  });

  it("never prefetches heatmap or transaction list on the analytics tab", () => {
    // Covers FEAT-ACCOUNT-015 — analytics tab never prefetches heatmap in route loader
    const calls: string[] = [];
    const queryClient = {
      prefetchQuery: vi.fn((opts: {queryKey: unknown}) => {
        calls.push(queryKeyName(opts));
        return Promise.resolve();
      }),
    };

    prefetchAccountPageData({
      queryClient: queryClient as never,
      address: "0x1",
      client: {} as never,
      networkName: "mainnet",
      networkValue: "https://api.mainnet.aptoslabs.com/v1",
      tab: "analytics",
    });

    expect(calls).toContain("accountResource");
    expect(calls).toContain("aptBalance");
    expect(calls).not.toContain("accountTxnCount");
    expect(calls).not.toContain("accountTxnVersions");
    expect(calls).not.toContain("accountTransactionHeatmap");
  });

  it("skips indexer prefetches when GraphQL is unavailable", () => {
    const calls: string[] = [];
    const queryClient = {
      prefetchQuery: vi.fn((opts: {queryKey: unknown}) => {
        calls.push(queryKeyName(opts));
        return Promise.resolve();
      }),
    };

    prefetchAccountPageData({
      queryClient: queryClient as never,
      address: "0x1",
      client: {} as never,
      networkName: "custom" as never,
      networkValue: "https://example.invalid/v1",
    });

    expect(calls).not.toContain("accountTxnCount");
    expect(calls).not.toContain("accountTxnVersions");
    expect(calls).toContain("aptBalance");
  });
});

describe("prefetchTransactionPageData", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("no-ops during SSR when window is undefined", () => {
    vi.unstubAllGlobals();
    const queryClient = {
      prefetchQuery: vi.fn(() => Promise.resolve()),
    };

    prefetchTransactionPageData(
      queryClient as never,
      "0xabc",
      {} as never,
      "https://api.mainnet.aptoslabs.com/v1",
    );

    expect(queryClient.prefetchQuery).not.toHaveBeenCalled();
  });

  it("prefetches the transaction without awaiting", () => {
    // Covers FEAT-TXN-015 — non-blocking transaction prefetch
    const calls: string[] = [];
    const queryClient = {
      prefetchQuery: vi.fn((opts: {queryKey: unknown}) => {
        calls.push(queryKeyName(opts));
        return Promise.resolve();
      }),
    };

    prefetchTransactionPageData(
      queryClient as never,
      "0xabc",
      {} as never,
      "https://api.mainnet.aptoslabs.com/v1",
    );

    expect(queryClient.prefetchQuery).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["transaction"]);
  });

  it("no-ops on an empty id", () => {
    const queryClient = {
      prefetchQuery: vi.fn(),
    };
    prefetchTransactionPageData(
      queryClient as never,
      "",
      {} as never,
      "https://api.mainnet.aptoslabs.com/v1",
    );
    expect(queryClient.prefetchQuery).not.toHaveBeenCalled();
  });
});

describe("loadAccountPagePrefetch", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns networkName without prefetching during SSR", () => {
    vi.unstubAllGlobals();
    const prefetchQuery = vi.fn(() => Promise.resolve());
    const accountResult = loadAccountPagePrefetch({
      address: "0x1",
      queryClient: {prefetchQuery} as never,
      search: {network: "mainnet"},
      tab: "modules",
    });
    const txnResult = loadTransactionPagePrefetch({
      txnHashOrVersion: "123",
      queryClient: {prefetchQuery} as never,
      search: {network: "mainnet"},
    });
    expect(accountResult).toEqual({networkName: "mainnet"});
    expect(txnResult).toEqual({networkName: "mainnet"});
    expect(prefetchQuery).not.toHaveBeenCalled();
  });

  it("does not prefetch ANS names", () => {
    const prefetchQuery = vi.fn();
    loadAccountPagePrefetch({
      address: "alice.apt",
      queryClient: {prefetchQuery} as never,
      search: {network: "mainnet"},
    });
    expect(prefetchQuery).not.toHaveBeenCalled();
  });

  it("starts layout prefetch for a hex address from object search params", () => {
    // Covers FEAT-ACCOUNT-013 — loader search is TanStack's parsed object
    const prefetchQuery = vi.fn(() => Promise.resolve());
    loadAccountPagePrefetch({
      address: "0x1",
      queryClient: {prefetchQuery} as never,
      search: {network: "mainnet", page: "2"},
    });
    expect(prefetchQuery.mock.calls.length).toBeGreaterThan(0);
  });

  it("skips transaction and full-resource prefetches when tab is modules", async () => {
    const calls: string[] = [];
    const prefetchQuery = vi.fn((opts: {queryKey: unknown}) => {
      calls.push(queryKeyName(opts));
      return Promise.resolve();
    });
    loadAccountPagePrefetch({
      address: "0x1",
      queryClient: {prefetchQuery} as never,
      search: {network: "mainnet"},
      tab: "modules",
    });
    await Promise.resolve();
    expect(calls).toContain("accountResource");
    expect(calls).not.toContain("accountTxnCount");
    expect(calls).not.toContain("accountTxnVersions");
    expect(calls).not.toContain("accountResources");
  });
});

describe("loadBlockPageData", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("awaits ensureQueryData during SSR with the matching block queryKey", async () => {
    // Covers FEAT-BLOCK-001 / FEAT-ROUTING-005 — awaited SSR block loader for hydration
    const ensureQueryData = vi.fn(async () => ({block_height: "12345"}));

    const result = await loadBlockPageData({
      height: "12345",
      queryClient: {ensureQueryData} as never,
      search: "?network=testnet",
    });

    expect(result).toEqual({});
    expect(ensureQueryData).toHaveBeenCalledTimes(1);
    const [opts] = ensureQueryData.mock.calls[0] as unknown as [
      {queryKey: unknown[]},
    ];
    expect(opts.queryKey).toEqual(["block", 12345, true, networks.testnet]);
  });

  it("skips SSR fetch when network is local", async () => {
    const ensureQueryData = vi.fn();

    const result = await loadBlockPageData({
      height: "10",
      queryClient: {ensureQueryData} as never,
      search: {network: "local"},
    });

    expect(result).toEqual({});
    expect(ensureQueryData).not.toHaveBeenCalled();
  });

  it("skips invalid block heights without calling ensureQueryData", async () => {
    const ensureQueryData = vi.fn();

    for (const height of ["", "abc", "-1", "12.5", "99999999999999999999"]) {
      await loadBlockPageData({
        height,
        queryClient: {ensureQueryData} as never,
        search: {network: "mainnet"},
      });
    }

    expect(ensureQueryData).not.toHaveBeenCalled();
  });

  it("swallows ensureQueryData errors so block error UI handles them", async () => {
    const ensureQueryData = vi.fn(async () => {
      throw new Error("block not found");
    });

    await expect(
      loadBlockPageData({
        height: "0",
        queryClient: {ensureQueryData} as never,
        search: {network: "mainnet"},
      }),
    ).resolves.toEqual({});
    expect(ensureQueryData).toHaveBeenCalledTimes(1);
  });
});
