// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-002 — Panora coin list caching, 429 resilience, and hardcoded baseline merge
import {afterEach, describe, expect, it, vi} from "vitest";
import type {CoinDescription} from "./useGetCoinList";
import {
  clearPanoraCoinListCache,
  fetchMainnetCoinList,
  getBaselineCoinList,
  mergePanoraWithHardcodedCoins,
  PANORA_CACHE_TTL_MS,
} from "./useGetCoinList";

describe("mergePanoraWithHardcodedCoins", () => {
  it("prepends mainnet USDt when Panora list omits it", () => {
    const panoraOnly: CoinDescription[] = [
      {
        chainId: 1,
        tokenAddress: "0x1::aptos_coin::AptosCoin",
        faAddress: "0xa",
        name: "Aptos Coin",
        symbol: "APT",
        decimals: 8,
        bridge: null,
        panoraSymbol: "APT",
        logoUrl: "",
        websiteUrl: null,
        category: "Native",
        panoraUI: true,
        isInPanoraTokenList: true,
        isBanned: false,
        coinGeckoId: null,
        coinMarketCapId: null,
        usdPrice: null,
        panoraTags: [],
      },
    ];

    const merged = mergePanoraWithHardcodedCoins("mainnet", panoraOnly);
    const usdt = merged.find((c) => c.symbol === "USDt");
    expect(usdt?.decimals).toBe(6);
    expect(usdt?.faAddress).toBe(
      "0x357b0b74bc833e95a115ad22604854d6b0fca151cecd94111770e5d6ffc9dc2b",
    );
  });
});

describe("getBaselineCoinList", () => {
  it("includes mainnet USDt without Panora", () => {
    const baseline = getBaselineCoinList("mainnet");
    expect(
      baseline.some(
        (c) =>
          c.symbol === "USDt" &&
          c.faAddress ===
            "0x357b0b74bc833e95a115ad22604854d6b0fca151cecd94111770e5d6ffc9dc2b",
      ),
    ).toBe(true);
  });
});

describe("fetchMainnetCoinList", () => {
  const samplePanoraCoin: CoinDescription = {
    chainId: 1,
    tokenAddress: null,
    faAddress:
      "0x9999999999999999999999999999999999999999999999999999999999999999",
    name: "Panora Test Token",
    symbol: "PTEST",
    decimals: 6,
    bridge: null,
    panoraSymbol: "PTEST",
    logoUrl: "",
    websiteUrl: null,
    category: "Native",
    panoraUI: true,
    isInPanoraTokenList: true,
    isBanned: false,
    coinGeckoId: null,
    coinMarketCapId: null,
    usdPrice: "2.5",
    panoraTags: ["Native", "Verified"],
  };

  afterEach(() => {
    clearPanoraCoinListCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("caches successful Panora responses in localStorage and avoids re-fetching while fresh", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({data: [samplePanoraCoin]}),
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await fetchMainnetCoinList();
    expect(first.isDegraded).toBeUndefined();
    expect(first.data.some((c) => c.symbol === "PTEST")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await fetchMainnetCoinList();
    expect(second.isDegraded).toBeUndefined();
    expect(second.data.some((c) => c.symbol === "PTEST")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to stale cached Panora coins on HTTP 429 and marks result degraded", async () => {
    const now = Date.now();
    window.localStorage.setItem(
      "aptos-explorer-panora-coinlist-v1",
      JSON.stringify({
        cachedAt: now - PANORA_CACHE_TTL_MS - 10_000,
        data: [samplePanoraCoin],
      }),
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({message: "Too Many Requests"}),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchMainnetCoinList();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.isDegraded).toBe(true);
    expect(result.data.some((c) => c.symbol === "PTEST")).toBe(true);
  });

  it("returns degraded baseline coins on HTTP 429 when no cache exists", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({message: "Too Many Requests"}),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchMainnetCoinList();
    expect(result.isDegraded).toBe(true);
    expect(result.data.length).toBeGreaterThan(0);
    expect(result.data.some((c) => c.symbol === "PTEST")).toBe(false);
  });

  it("handles malformed Panora payload, corrupted localStorage, and abort signal gracefully", async () => {
    window.localStorage.setItem("aptos-explorer-panora-coinlist-v1", "{bad");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({data: "not-an-array"}),
    });
    vi.stubGlobal("fetch", fetchMock);

    const invalidResult = await fetchMainnetCoinList();
    expect(invalidResult.isDegraded).toBe(true);
    expect(invalidResult.data.length).toBeGreaterThan(0);

    const controller = new AbortController();
    fetchMock.mockImplementationOnce(
      async (_url: string, init?: RequestInit) => {
        expect(init?.signal).toBeDefined();
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      },
    );
    const abortedResult = await fetchMainnetCoinList(controller.signal);
    expect(abortedResult.isDegraded).toBe(true);
  });

  it("enforces cooldown after HTTP 429 so repeated callers do not hammer Panora", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({"Retry-After": "120"}),
      json: async () => ({message: "Too Many Requests"}),
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await fetchMainnetCoinList();
    expect(first.isDegraded).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second call during cooldown immediately returns degraded baseline with 0 fetches
    const second = await fetchMainnetCoinList();
    expect(second.isDegraded).toBe(true);
    expect(second.data.length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
