import {useQuery} from "@tanstack/react-query";
import {useMemo} from "react";
import {useNetworkName} from "../../global-config";
import {parseRetryAfterHeader} from "../client";
import type {CoinDescription} from "./useGetCoinList";
import {
  clearCoinGeckoCooldown,
  isInCoinGeckoCooldown,
  PRICE_429_COOLDOWN_MS,
  setCoinGeckoCooldown,
} from "./useGetPrice";

const COINGECKO_API_ENDPOINT = "https://api.coingecko.com/api/v3/coins/markets";
const MARKET_DATA_CACHE_PREFIX = "aptos-explorer-coingecko-market-v1:";
export const MARKET_DATA_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes

// Rate limiting: CoinGecko free tier allows 10-50 calls/minute depending on endpoint and usage.
// We add a delay between batch requests to avoid hitting rate limits.
// 1500ms (~40 calls/minute) is intentionally conservative: it stays well below the upper limit,
// adds a safety margin for bursts / retries, and slightly favors reliability over minimal latency.
// If CoinGecko limits or usage patterns change, this value can be tuned, but should remain within
// the documented rate window to avoid HTTP 429 responses.
const BATCH_DELAY_MS = 1500;

export type CoinMarketData = {
  id: string;
  current_price: number | null;
  market_cap: number | null;
  total_supply: number | null;
  circulating_supply: number | null;
  price_change_percentage_24h: number | null;
};

export type CoinMarketDataResult = {
  data: Record<string, CoinMarketData>;
  errors: string[];
};

type MarketDataCacheRecord = {
  cachedAt: number;
  data: CoinMarketData;
};

function readMarketDataCache(id: string): MarketDataCacheRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${MARKET_DATA_CACHE_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketDataCacheRecord>;
    if (
      typeof parsed.cachedAt !== "number" ||
      !parsed.data ||
      typeof parsed.data !== "object" ||
      typeof parsed.data.id !== "string"
    ) {
      return null;
    }
    return {cachedAt: parsed.cachedAt, data: parsed.data};
  } catch {
    return null;
  }
}

function writeMarketDataCache(coin: CoinMarketData): void {
  if (typeof window === "undefined" || !coin?.id) return;
  try {
    const payload: MarketDataCacheRecord = {cachedAt: Date.now(), data: coin};
    window.localStorage.setItem(
      `${MARKET_DATA_CACHE_PREFIX}${coin.id}`,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function clearCoinMarketDataCache(): void {
  clearCoinGeckoCooldown();
  if (typeof window === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(MARKET_DATA_CACHE_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors.
  }
}

// Helper to delay execution
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetches market data (price, market cap, supply) for multiple coins from CoinGecko.
 * Returns a map of coinGeckoId -> market data for easy lookup, along with any errors.
 *
 * Uses per-coin localStorage caching (20 min TTL) and shares the CoinGecko 429
 * cooldown with `useGetPrice` so rate limits stop further batch requests immediately.
 */
export async function getCoinMarketData(
  coinGeckoIds: string[],
): Promise<CoinMarketDataResult> {
  if (coinGeckoIds.length === 0) {
    return {data: {}, errors: []};
  }

  const now = Date.now();
  const results: Record<string, CoinMarketData> = {};
  const staleById: Record<string, CoinMarketData> = {};
  const idsToFetch: string[] = [];

  for (const id of coinGeckoIds) {
    const cached = readMarketDataCache(id);
    if (cached && now - cached.cachedAt < MARKET_DATA_CACHE_TTL_MS) {
      results[id] = cached.data;
    } else {
      if (cached) {
        staleById[id] = cached.data;
      }
      idsToFetch.push(id);
    }
  }

  if (idsToFetch.length === 0) {
    return {data: results, errors: []};
  }

  if (isInCoinGeckoCooldown(now)) {
    for (const id of idsToFetch) {
      if (staleById[id]) {
        results[id] = staleById[id];
      }
    }
    return {data: results, errors: []};
  }

  // CoinGecko limits to 250 coins per request
  const batchSize = 250;
  const errors: string[] = [];

  for (let i = 0; i < idsToFetch.length; i += batchSize) {
    if (isInCoinGeckoCooldown()) {
      break;
    }
    // Add delay between batches to respect rate limits (skip for first batch)
    if (i > 0) {
      await delay(BATCH_DELAY_MS);
    }

    const batch = idsToFetch.slice(i, i + batchSize);
    const query = {
      vs_currency: "usd",
      ids: batch.join(","),
      order: "market_cap_desc",
      per_page: batchSize.toString(),
      page: "1",
      sparkline: "false",
    };

    const queryString = new URLSearchParams(query);
    const url = `${COINGECKO_API_ENDPOINT}?${queryString}`;

    try {
      const response = await fetch(url, {
        method: "GET",
      });

      if (!response.ok) {
        const errorMsg = `CoinGecko API error: ${response.status}${response.status === 429 ? " (rate limited)" : ""}`;
        console.error(errorMsg);
        errors.push(errorMsg);

        if (response.status === 429) {
          const retryAfter = parseRetryAfterHeader(
            response.headers?.get?.("retry-after"),
          );
          setCoinGeckoCooldown(
            Math.max(PRICE_429_COOLDOWN_MS, retryAfter ?? 0),
          );
          break;
        }
        continue;
      }

      const data: CoinMarketData[] = await response.json();
      for (const coin of data) {
        results[coin.id] = coin;
        writeMarketDataCache(coin);
      }
    } catch (error) {
      const errorMsg = `Error fetching CoinGecko market data: ${error instanceof Error ? error.message : "Unknown error"}`;
      console.error(errorMsg);
      errors.push(errorMsg);
    }
  }

  for (const id of idsToFetch) {
    if (!results[id] && staleById[id]) {
      results[id] = staleById[id];
    }
  }

  return {data: results, errors};
}

/**
 * Hook to fetch market data for coins that have a CoinGecko ID.
 * Returns a map of coinGeckoId -> market data, along with loading and error states.
 */
export function useGetCoinMarketData(coins: CoinDescription[]) {
  const networkName = useNetworkName();
  // Extract unique CoinGecko IDs from the coin list and sort them for stable query key
  const sortedUniqueIds = useMemo(() => {
    const coinGeckoIds = coins
      .map((coin) => coin.coinGeckoId)
      .filter((id): id is string => id !== null && id !== undefined);

    return [...new Set(coinGeckoIds)].sort();
  }, [coins]);

  const queryResult = useQuery<CoinMarketDataResult>({
    // Use array directly as query key - React Query handles array comparisons efficiently
    queryKey: ["coinMarketData", networkName, sortedUniqueIds],
    queryFn: () => getCoinMarketData(sortedUniqueIds),
    enabled: networkName === "mainnet" && sortedUniqueIds.length > 0,
    // Market data moves, but it does not need to refetch on every revisit.
    staleTime: 30 * 60 * 1000,
    gcTime: 6 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  return {
    data: queryResult.data?.data,
    errors: queryResult.data?.errors ?? [],
    isLoading: queryResult.isLoading,
    isError: queryResult.isError,
    error: queryResult.error,
  };
}
