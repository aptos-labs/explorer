import {Network} from "@aptos-labs/ts-sdk";
import type {CoinDescription} from "../../../api/hooks/useGetCoinList";
import {
  VerifiedType,
  verifiedLevel,
} from "../../../components/Table/VerifiedCell";
import {assertNever, tryStandardizeAddress} from "../../../utils";
import {findCoinData} from "../../Transaction/utils";
import {coinOrderIndex} from "../../utils";
import type {CoinDescriptionPlusAmount} from "../Components/CoinsTable";

export type RawAccountCoinBalance = {
  amount: number;
  asset_type: string;
  metadata?: {
    name: string;
    decimals: number;
    symbol: string;
    token_standard: string;
  } | null;
};

export type PortfolioUsdSummary = {
  /** Sum of USD values across eligible verified & recognized holdings, or null when unavailable. */
  totalUsd: number | null;
  /** Number of eligible non-zero holdings that had a valid positive USD price. */
  pricedAssetCount: number;
  /** Total number of eligible non-zero verified/recognized holdings. */
  eligibleAssetCount: number;
  /** Percentage share (0..100) keyed by `getPortfolioAssetKey(coin)` for priced eligible assets. */
  shareByAssetKey: Record<string, number>;
};

const APT_COIN_TYPE = "0x1::aptos_coin::AptosCoin";
const APT_FA_ADDRESS =
  "0x000000000000000000000000000000000000000000000000000000000000000a";

export function isAptAssetType(assetType: string | null | undefined): boolean {
  if (!assetType) return false;
  if (assetType === APT_COIN_TYPE) return true;
  return tryStandardizeAddress(assetType) === APT_FA_ADDRESS;
}

export function getPortfolioAssetKey(
  coin: Pick<
    CoinDescriptionPlusAmount,
    "tokenAddress" | "faAddress" | "assetType"
  >,
): string {
  return coin.tokenAddress ?? coin.faAddress ?? coin.assetType;
}

/**
 * Only verified and recognized Mainnet assets contribute to Total Portfolio USD.
 * Unverified, spam, and banned assets are strictly excluded.
 */
export function isPortfolioEligibleVerification(level: VerifiedType): boolean {
  switch (level) {
    case VerifiedType.NATIVE_TOKEN:
    case VerifiedType.LABS_VERIFIED:
    case VerifiedType.COMMUNITY_VERIFIED:
    case VerifiedType.RECOGNIZED:
      return true;
    case VerifiedType.UNVERIFIED:
    case VerifiedType.LABS_BANNED:
    case VerifiedType.COMMUNITY_BANNED:
    case VerifiedType.DISABLED:
      return false;
    default:
      return assertNever(level);
  }
}

/**
 * Map raw indexer fungible asset balances to enriched `CoinDescriptionPlusAmount`
 * entries matching `CoinsTab` / `CoinsTable` semantics.
 */
export function parseAccountCoins(
  coins: readonly RawAccountCoinBalance[],
  coinList: readonly CoinDescription[],
): CoinDescriptionPlusAmount[] {
  if (!coins.length) {
    return [];
  }

  return coins
    .filter(
      (
        coin,
      ): coin is RawAccountCoinBalance & {
        metadata: NonNullable<RawAccountCoinBalance["metadata"]>;
      } => Boolean(coin.metadata),
    )
    .map((coin): CoinDescriptionPlusAmount => {
      const foundCoin = findCoinData(
        coinList as CoinDescription[],
        coin.asset_type,
      );
      const isV2 = coin.metadata.token_standard === "v2";
      const confidentialMetadataKey = isV2
        ? coin.asset_type
        : (foundCoin?.faAddress ?? null);

      if (!foundCoin) {
        return {
          name: coin.metadata.name,
          amount: coin.amount,
          decimals: coin.metadata.decimals,
          symbol: coin.metadata.symbol,
          assetType: coin.asset_type,
          assetVersion: coin.metadata.token_standard,
          chainId: 0,
          tokenAddress:
            coin.metadata.token_standard === "v1" ? coin.asset_type : null,
          faAddress:
            coin.metadata.token_standard === "v2" ? coin.asset_type : null,
          bridge: null,
          panoraSymbol: null,
          logoUrl: "",
          websiteUrl: null,
          category: "N/A",
          isInPanoraTokenList: false,
          isBanned: false,
          panoraOrderIndex: 20000000,
          coinGeckoId: null,
          coinMarketCapId: null,
          tokenStandard: coin.metadata.token_standard,
          usdPrice: null,
          panoraTags: [],
          panoraUI: false,
          native: false,
          usdValue: 0,
          confidentialMetadataKey,
        };
      }

      const parsedPrice = foundCoin.usdPrice
        ? Number.parseFloat(foundCoin.usdPrice)
        : Number.NaN;
      const hasValidPrice = Number.isFinite(parsedPrice) && parsedPrice > 0;

      return {
        ...foundCoin,
        amount: coin.amount,
        tokenStandard: coin.metadata.token_standard,
        usdValue: hasValidPrice
          ? Math.round(
              100 *
                (Number.EPSILON +
                  (parsedPrice * coin.amount) / 10 ** coin.metadata.decimals),
            ) / 100
          : null,
        assetType: coin.asset_type,
        assetVersion: coin.metadata.token_standard,
        confidentialMetadataKey,
      };
    })
    .sort((a, b) => {
      return (
        coinOrderIndex(a as CoinDescription) -
        coinOrderIndex(b as CoinDescription)
      );
    })
    .sort((a, b) => {
      return (b.usdValue ?? -1) - (a.usdValue ?? -1);
    });
}

function resolveUnitUsdPrice(
  coin: CoinDescriptionPlusAmount,
  fallbackAptPriceUsd: number | null | undefined,
): number | null {
  if (coin.usdPrice) {
    const parsed = Number.parseFloat(coin.usdPrice);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  if (
    fallbackAptPriceUsd !== null &&
    fallbackAptPriceUsd !== undefined &&
    Number.isFinite(fallbackAptPriceUsd) &&
    fallbackAptPriceUsd > 0 &&
    (isAptAssetType(coin.assetType) ||
      isAptAssetType(coin.tokenAddress) ||
      isAptAssetType(coin.faAddress))
  ) {
    return fallbackAptPriceUsd;
  }
  return null;
}

/**
 * Compute Total Portfolio USD and per-asset `%` share across Mainnet verified
 * and recognized coin/FA holdings.
 */
export function computePortfolioUsdSummary(
  parsedCoins: readonly CoinDescriptionPlusAmount[],
  networkName: string,
  fallbackAptPriceUsd?: number | null,
): PortfolioUsdSummary {
  if (networkName !== Network.MAINNET || parsedCoins.length === 0) {
    return {
      totalUsd: null,
      pricedAssetCount: 0,
      eligibleAssetCount: 0,
      shareByAssetKey: {},
    };
  }

  let totalUsd = 0;
  let pricedAssetCount = 0;
  let eligibleAssetCount = 0;
  const eligibleUsdByKey = new Map<string, number>();

  for (const coin of parsedCoins) {
    if (
      typeof coin.amount !== "number" ||
      !Number.isFinite(coin.amount) ||
      coin.amount <= 0 ||
      typeof coin.decimals !== "number" ||
      !Number.isFinite(coin.decimals) ||
      coin.decimals < 0
    ) {
      continue;
    }

    const assetKey = getPortfolioAssetKey(coin);
    const verification = verifiedLevel(
      {
        id: assetKey || "Unknown",
        known: coin.chainId !== 0,
        isBanned: coin.isBanned,
        isInPanoraTokenList: coin.isInPanoraTokenList,
        symbol: coin.panoraSymbol ?? coin.symbol,
      },
      networkName,
    );

    if (!isPortfolioEligibleVerification(verification.level)) {
      continue;
    }

    eligibleAssetCount += 1;

    const unitPrice = resolveUnitUsdPrice(coin, fallbackAptPriceUsd);
    if (unitPrice === null) {
      continue;
    }

    const exactUsd = (unitPrice * coin.amount) / 10 ** coin.decimals;
    if (!Number.isFinite(exactUsd) || exactUsd < 0) {
      continue;
    }

    totalUsd += exactUsd;
    pricedAssetCount += 1;
    eligibleUsdByKey.set(
      assetKey,
      (eligibleUsdByKey.get(assetKey) ?? 0) + exactUsd,
    );
  }

  if (pricedAssetCount === 0) {
    return {
      totalUsd: null,
      pricedAssetCount: 0,
      eligibleAssetCount,
      shareByAssetKey: {},
    };
  }

  const shareByAssetKey: Record<string, number> = {};
  if (totalUsd > 0) {
    for (const [key, value] of eligibleUsdByKey.entries()) {
      shareByAssetKey[key] = (value / totalUsd) * 100;
    }
  }

  return {
    totalUsd,
    pricedAssetCount,
    eligibleAssetCount,
    shareByAssetKey,
  };
}
