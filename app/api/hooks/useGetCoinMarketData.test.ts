// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from "vitest";
import {
  clearCoinMarketDataCache,
  getCoinMarketData,
  MARKET_DATA_CACHE_TTL_MS,
} from "./useGetCoinMarketData";
import {isInCoinGeckoCooldown, setCoinGeckoCooldown} from "./useGetPrice";

// Covers M2 — CoinGecko market data shares 429 cooldown with useGetPrice,
// breaks immediately on 429, and caches entries in localStorage.

describe("getCoinMarketData", () => {
  afterEach(() => {
    clearCoinMarketDataCache();
    window.localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("caches fetched coins in localStorage and avoids repeat fetches while fresh", async () => {
    const aptData = {
      id: "aptos",
      current_price: 10.5,
      market_cap: 5_000_000_000,
      total_supply: 1_000_000_000,
      circulating_supply: 500_000_000,
      price_change_percentage_24h: 2.5,
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => [aptData],
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await getCoinMarketData(["aptos"]);
    expect(first.data.aptos).toEqual(aptData);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await getCoinMarketData(["aptos"]);
    expect(second.data.aptos).toEqual(aptData);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("breaks immediately out of multi-batch fetches on 429 and sets shared CoinGecko cooldown", async () => {
    const ids = Array.from({length: 300}, (_, i) => `coin-${i}`);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({"Retry-After": "120"}),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await getCoinMarketData(ids);

    // Must stop after the first 429 batch instead of continuing to batch 2.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.errors).toHaveLength(1);
    expect(isInCoinGeckoCooldown()).toBe(true);
    consoleError.mockRestore();
  });

  it("skips network requests during an active shared cooldown and returns stale cached data", async () => {
    const aptData = {
      id: "aptos",
      current_price: 9.0,
      market_cap: 4_000_000_000,
      total_supply: 1_000_000_000,
      circulating_supply: 500_000_000,
      price_change_percentage_24h: -1.0,
    };
    const baseNow = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(baseNow);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => [aptData],
    });
    vi.stubGlobal("fetch", fetchMock);

    await getCoinMarketData(["aptos"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Advance past cache TTL and activate shared cooldown (e.g. set by useGetPrice)
    const later = baseNow + MARKET_DATA_CACHE_TTL_MS + 10_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    setCoinGeckoCooldown(60_000);

    const duringCooldown = await getCoinMarketData(["aptos"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(duringCooldown.data.aptos).toEqual(aptData);
  });
});
