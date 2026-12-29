// Covers FEAT-ACCOUNT-002 — Total Portfolio USD computation and verification gating
import {describe, expect, it} from "vitest";
import type {CoinDescription} from "../../../api/hooks/useGetCoinList";
import {VerifiedType} from "../../../components/Table/VerifiedCell";
import {
  computePortfolioUsdSummary,
  getPortfolioAssetKey,
  isAptAssetType,
  isPortfolioEligibleVerification,
  parseAccountCoins,
  type RawAccountCoinBalance,
} from "./portfolioUsd";

function makeCoinDesc(overrides: Partial<CoinDescription>): CoinDescription {
  return {
    chainId: 1,
    tokenAddress: null,
    faAddress: null,
    name: "Sample Coin",
    symbol: "SMP",
    decimals: 6,
    bridge: null,
    panoraSymbol: null,
    logoUrl: "",
    websiteUrl: null,
    category: "Native",
    panoraUI: true,
    isInPanoraTokenList: true,
    isBanned: false,
    panoraOrderIndex: 10,
    coinGeckoId: null,
    coinMarketCapId: null,
    usdPrice: "1.00",
    panoraTags: ["Verified"],
    ...overrides,
  };
}

describe("FEAT-ACCOUNT-002 — isPortfolioEligibleVerification", () => {
  it("includes only verified and recognized asset levels", () => {
    expect(isPortfolioEligibleVerification(VerifiedType.NATIVE_TOKEN)).toBe(
      true,
    );
    expect(isPortfolioEligibleVerification(VerifiedType.LABS_VERIFIED)).toBe(
      true,
    );
    expect(
      isPortfolioEligibleVerification(VerifiedType.COMMUNITY_VERIFIED),
    ).toBe(true);
    expect(isPortfolioEligibleVerification(VerifiedType.RECOGNIZED)).toBe(true);
  });

  it("excludes unverified, banned, and disabled asset levels", () => {
    expect(isPortfolioEligibleVerification(VerifiedType.UNVERIFIED)).toBe(
      false,
    );
    expect(isPortfolioEligibleVerification(VerifiedType.LABS_BANNED)).toBe(
      false,
    );
    expect(isPortfolioEligibleVerification(VerifiedType.COMMUNITY_BANNED)).toBe(
      false,
    );
    expect(isPortfolioEligibleVerification(VerifiedType.DISABLED)).toBe(false);
  });
});

describe("FEAT-ACCOUNT-002 — isAptAssetType", () => {
  it("detects AptosCoin v1 and 0xa FA addresses", () => {
    expect(isAptAssetType("0x1::aptos_coin::AptosCoin")).toBe(true);
    expect(isAptAssetType("0xa")).toBe(true);
    expect(
      isAptAssetType(
        "0x000000000000000000000000000000000000000000000000000000000000000a",
      ),
    ).toBe(true);
    expect(isAptAssetType("0x1::usdc::USDC")).toBe(false);
    expect(isAptAssetType(null)).toBe(false);
  });
});

describe("FEAT-ACCOUNT-002 — parseAccountCoins & computePortfolioUsdSummary", () => {
  const aptDesc = makeCoinDesc({
    tokenAddress: "0x1::aptos_coin::AptosCoin",
    faAddress: "0xa",
    name: "Aptos Coin",
    symbol: "APT",
    decimals: 8,
    usdPrice: "10.00",
    panoraOrderIndex: 1,
  });

  const usdcDesc = makeCoinDesc({
    faAddress:
      "0xbae207659db88bea0cbead6da0ed00aac12edcdda169e591cd41c94180b46f3b",
    name: "USD Coin",
    symbol: "USDC",
    decimals: 6,
    usdPrice: "1.00",
    panoraOrderIndex: 2,
  });

  const recognizedDesc = makeCoinDesc({
    faAddress:
      "0x0000000000000000000000000000000000000000000000000000000000001234",
    name: "Recognized Token",
    symbol: "REC",
    decimals: 6,
    isInPanoraTokenList: false, // chainId=1 -> Recognized
    usdPrice: "2.00",
    panoraOrderIndex: 3,
  });

  const bannedDesc = makeCoinDesc({
    faAddress:
      "0x0000000000000000000000000000000000000000000000000000000000009999",
    name: "Spam Banned Token",
    symbol: "SPAM",
    decimals: 6,
    isBanned: true,
    usdPrice: "5000.00",
    panoraOrderIndex: 4,
  });

  const rawBalances: RawAccountCoinBalance[] = [
    {
      amount: 10 * 1e8, // 10 APT = $100
      asset_type: "0x1::aptos_coin::AptosCoin",
      metadata: {
        name: "Aptos Coin",
        decimals: 8,
        symbol: "APT",
        token_standard: "v1",
      },
    },
    {
      amount: 250 * 1e6, // 250 USDC = $250
      asset_type: usdcDesc.faAddress!,
      metadata: {
        name: "USD Coin",
        decimals: 6,
        symbol: "USDC",
        token_standard: "v2",
      },
    },
    {
      amount: 25 * 1e6, // 25 REC = $50
      asset_type: recognizedDesc.faAddress!,
      metadata: {
        name: "Recognized Token",
        decimals: 6,
        symbol: "REC",
        token_standard: "v2",
      },
    },
    {
      amount: 100 * 1e6, // Banned spam token — must be excluded!
      asset_type: bannedDesc.faAddress!,
      metadata: {
        name: "Spam Banned Token",
        decimals: 6,
        symbol: "SPAM",
        token_standard: "v2",
      },
    },
    {
      amount: 999 * 1e6, // Unverified unknown token — must be excluded!
      asset_type: "0xdeadbeef::fake::FAKE",
      metadata: {
        name: "Fake Coin",
        decimals: 6,
        symbol: "FAKE",
        token_standard: "v1",
      },
    },
    {
      amount: 0, // Zero balance — must be skipped!
      asset_type: usdcDesc.faAddress!,
      metadata: {
        name: "USD Coin",
        decimals: 6,
        symbol: "USDC",
        token_standard: "v2",
      },
    },
    {
      amount: 100,
      asset_type: "0xabc::no_meta::NOMETA",
      metadata: null,
    },
  ];

  it("sums only Mainnet verified and recognized holdings and computes accurate % shares", () => {
    const parsed = parseAccountCoins(rawBalances, [
      aptDesc,
      usdcDesc,
      recognizedDesc,
      bannedDesc,
    ]);
    const summary = computePortfolioUsdSummary(parsed, "mainnet");

    expect(summary.totalUsd).toBeCloseTo(400, 6);
    expect(summary.pricedAssetCount).toBe(3);
    expect(summary.eligibleAssetCount).toBe(3);
    expect(summary.shareByAssetKey["0x1::aptos_coin::AptosCoin"]).toBeCloseTo(
      25,
      4,
    );
    expect(summary.shareByAssetKey[usdcDesc.faAddress!]).toBeCloseTo(62.5, 4);
    expect(summary.shareByAssetKey[recognizedDesc.faAddress!]).toBeCloseTo(
      12.5,
      4,
    );
    // Banned & unverified assets never appear in shareByAssetKey
    expect(summary.shareByAssetKey[bannedDesc.faAddress!]).toBeUndefined();
    expect(summary.shareByAssetKey["0xdeadbeef::fake::FAKE"]).toBeUndefined();
  });

  it("uses fallback CoinGecko APT price when APT coin list entry lacks usdPrice", () => {
    const aptNoPrice = makeCoinDesc({
      ...aptDesc,
      usdPrice: null,
    });
    const parsed = parseAccountCoins([rawBalances[0]], [aptNoPrice]);
    const summary = computePortfolioUsdSummary(parsed, "mainnet", 12.5);

    expect(summary.totalUsd).toBeCloseTo(125, 6);
    expect(summary.pricedAssetCount).toBe(1);
    expect(
      summary.shareByAssetKey[getPortfolioAssetKey(parsed[0])],
    ).toBeCloseTo(100, 4);
  });

  it("returns null totalUsd on Testnet/Devnet or when no eligible priced assets exist", () => {
    const parsed = parseAccountCoins(rawBalances, [aptDesc, usdcDesc]);
    const testnetSummary = computePortfolioUsdSummary(parsed, "testnet", 10);
    expect(testnetSummary.totalUsd).toBeNull();
    expect(testnetSummary.pricedAssetCount).toBe(0);

    const emptySummary = computePortfolioUsdSummary([], "mainnet", 10);
    expect(emptySummary.totalUsd).toBeNull();

    const unpricedApt = parseAccountCoins(
      [rawBalances[0]],
      [makeCoinDesc({...aptDesc, usdPrice: null})],
    );
    const noPriceSummary = computePortfolioUsdSummary(
      unpricedApt,
      "mainnet",
      null,
    );
    expect(noPriceSummary.totalUsd).toBeNull();
    expect(noPriceSummary.eligibleAssetCount).toBe(1);
  });
});
