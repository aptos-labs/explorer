// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-001 — CoinGecko price localStorage caching & 429 cooldown
import {afterEach, describe, expect, it, vi} from "vitest";
import {clearPriceCache, getPrice, PRICE_STALE_TIME} from "./useGetPrice";

describe("getPrice caching & 429 resilience", () => {
  afterEach(() => {
    clearPriceCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("caches successful CoinGecko responses in localStorage while fresh", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({aptos: {usd: 11.42}}),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPrice("aptos")).resolves.toBe(11.42);
    await expect(getPrice("aptos")).resolves.toBe(11.42);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to stale cached price and enforces cooldown on HTTP 429", async () => {
    window.localStorage.setItem(
      "aptos-explorer-coingecko-price-v1:aptos",
      JSON.stringify({
        cachedAt: Date.now() - PRICE_STALE_TIME - 10_000,
        price: 9.85,
      }),
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({"Retry-After": "60"}),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPrice("aptos")).resolves.toBe(9.85);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Subsequent request during cooldown reuses stale cache without hitting CoinGecko
    await expect(getPrice("aptos")).resolves.toBe(9.85);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null on uncached HTTP error or malformed payload", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ok: false, status: 500})
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({aptos: {usd: "not-a-number"}}),
      });
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPrice("aptos")).resolves.toBeNull();
    await expect(getPrice("aptos")).resolves.toBeNull();
    errorSpy.mockRestore();
  });
});
