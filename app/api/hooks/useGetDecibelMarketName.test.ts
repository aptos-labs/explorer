import {describe, expect, it, vi} from "vitest";
import {DECIBEL_CONTRACTS} from "../../utils/decibel";
import {
  fetchMarketConfig,
  getDecibelContractsForNetwork,
} from "./useGetDecibelMarketName";

// Covers M1 — Decibel market lookup probes only the active network's contract
// and rethrows transient/429 errors so staleTime: Infinity is not poisoned.

describe("getDecibelContractsForNetwork", () => {
  it("selects only the mainnet contract on mainnet and testnet contract on testnet", () => {
    expect(getDecibelContractsForNetwork("mainnet")).toEqual([
      DECIBEL_CONTRACTS[0],
    ]);
    expect(getDecibelContractsForNetwork("testnet")).toEqual([
      DECIBEL_CONTRACTS[1],
    ]);
    expect(getDecibelContractsForNetwork("decibel")).toEqual(DECIBEL_CONTRACTS);
  });
});

describe("fetchMarketConfig", () => {
  it("returns undefined config on 404 without probing the other network's contract", async () => {
    const getAccountResource = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("Not Found"), {status: 404}));

    const config = await fetchMarketConfig(
      {getAccountResource},
      "0xmarket",
      "mainnet",
    )();

    expect(getAccountResource).toHaveBeenCalledTimes(1);
    expect(getAccountResource).toHaveBeenCalledWith(
      "0xmarket",
      `${DECIBEL_CONTRACTS[0]}::perp_market_config::PerpMarketConfiguration`,
    );
    expect(config.name).toBeUndefined();
  });

  it("rethrows 429 and 5xx errors instead of caching an empty config forever", async () => {
    const err429 = Object.assign(new Error("Too Many Requests"), {status: 429});
    const getAccountResource = vi.fn().mockRejectedValue(err429);

    await expect(
      fetchMarketConfig({getAccountResource}, "0xmarket", "mainnet")(),
    ).rejects.toBe(err429);

    const err503 = Object.assign(new Error("Service Unavailable"), {
      status: 503,
    });
    getAccountResource.mockRejectedValueOnce(err503);

    await expect(
      fetchMarketConfig({getAccountResource}, "0xmarket", "testnet")(),
    ).rejects.toBe(err503);
  });

  it("parses market name and precision when resource exists", async () => {
    const getAccountResource = vi.fn().mockResolvedValue({
      data: {
        info: {name: "APT/USDC"},
        precision: {sz_precision: {decimals: 4}},
      },
    });

    const config = await fetchMarketConfig(
      {getAccountResource},
      "0xmarket",
      "mainnet",
    )();

    expect(config).toEqual({
      name: "APT/USDC",
      baseAsset: "APT",
      quoteAsset: "USDC",
      szDecimals: 4,
      priceDecimals: 6,
    });
  });
});
