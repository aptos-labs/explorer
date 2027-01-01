import {useQuery} from "@tanstack/react-query";
import {parseRetryAfterHeader} from "../client";

const COINGECKO_API_ENDPOINT = "https://api.coingecko.com/api/v3/simple/price";
const PRICE_CACHE_STORAGE_PREFIX = "aptos-explorer-coingecko-price-v1:";
const PRICE_COOLDOWN_STORAGE_KEY = "aptos-explorer-coingecko-cooldown-v1";

export const PRICE_STALE_TIME = 5 * 60 * 1000;
export const PRICE_GC_TIME = 30 * 60 * 1000;
export const PRICE_FETCH_TIMEOUT_MS = 8_000;
export const PRICE_429_COOLDOWN_MS = 5 * 60 * 1000;

type PriceCacheRecord = {
  cachedAt: number;
  price: number;
};

let coinGeckoCooldownUntilMs = 0;

export function getCoinGeckoCooldownUntil(): number {
  let until = coinGeckoCooldownUntilMs;
  if (typeof window !== "undefined") {
    try {
      const raw =
        window.localStorage.getItem(PRICE_COOLDOWN_STORAGE_KEY) ??
        window.sessionStorage.getItem(PRICE_COOLDOWN_STORAGE_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > until) {
          until = parsed;
        }
      }
    } catch {
      // Ignore storage errors.
    }
  }
  return until;
}

export function isInCoinGeckoCooldown(nowMs: number = Date.now()): boolean {
  return nowMs < getCoinGeckoCooldownUntil();
}

export function setCoinGeckoCooldown(durationMs: number): void {
  const until = Date.now() + durationMs;
  coinGeckoCooldownUntilMs = Math.max(coinGeckoCooldownUntilMs, until);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        PRICE_COOLDOWN_STORAGE_KEY,
        String(coinGeckoCooldownUntilMs),
      );
    } catch {
      // Ignore storage errors.
    }
  }
}

export function clearCoinGeckoCooldown(): void {
  coinGeckoCooldownUntilMs = 0;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PRICE_COOLDOWN_STORAGE_KEY);
    window.sessionStorage.removeItem(PRICE_COOLDOWN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function readPriceCache(coinId: string): PriceCacheRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      `${PRICE_CACHE_STORAGE_PREFIX}${coinId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PriceCacheRecord>;
    if (
      typeof parsed.cachedAt !== "number" ||
      typeof parsed.price !== "number" ||
      !Number.isFinite(parsed.price)
    ) {
      return null;
    }
    return {cachedAt: parsed.cachedAt, price: parsed.price};
  } catch {
    return null;
  }
}

function writePriceCache(coinId: string, price: number): void {
  if (typeof window === "undefined" || !Number.isFinite(price)) return;
  try {
    const payload: PriceCacheRecord = {cachedAt: Date.now(), price};
    window.localStorage.setItem(
      `${PRICE_CACHE_STORAGE_PREFIX}${coinId}`,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function clearPriceCache(): void {
  clearCoinGeckoCooldown();
  if (typeof window === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PRICE_CACHE_STORAGE_PREFIX)) {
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

/**
 * Fetches the USD price for a cryptocurrency using its CoinGecko ID.
 * Uses a 5-minute localStorage cache, 8s timeout, and 429 cooldown with
 * stale-cache fallback so page reloads do not hammer CoinGecko.
 */
export async function getPrice(
  coinId: string = "aptos",
  signal?: AbortSignal,
): Promise<number | null> {
  const cached = readPriceCache(coinId);
  if (cached && Date.now() - cached.cachedAt < PRICE_STALE_TIME) {
    return cached.price;
  }

  if (Date.now() < getCoinGeckoCooldownUntil()) {
    return cached?.price ?? null;
  }

  const query = {
    ids: coinId,
    vs_currencies: "usd",
  };

  const queryString = new URLSearchParams(query);
  const url = `${COINGECKO_API_ENDPOINT}?${queryString}`;

  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onAbort, {once: true});
  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, PRICE_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
    });

    if (response.status === 429) {
      const retryAfter = parseRetryAfterHeader(
        response.headers?.get?.("retry-after"),
      );
      setCoinGeckoCooldown(Math.max(PRICE_429_COOLDOWN_MS, retryAfter ?? 0));
      return cached?.price ?? null;
    }

    if (!response.ok) {
      console.error(`HTTP error! Status: ${response.status}`);
      return cached?.price ?? null;
    }

    const data = await response.json();
    const price = Number(data?.[coinId]?.usd);
    if (!Number.isFinite(price)) {
      return cached?.price ?? null;
    }
    writePriceCache(coinId, price);
    return price;
  } catch (error) {
    console.error(`Error fetching ${coinId} price from CoinGecko:`, error);
    return cached?.price ?? null;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * Fetches the USD price for a cryptocurrency using its CoinGecko ID.
 *
 * @param coinId - The CoinGecko ID of the cryptocurrency (defaults to "aptos")
 * @returns React Query result object containing the price data and query state
 */
export function useGetPrice(
  coinId: string = "aptos",
  options?: {enabled?: boolean},
) {
  return useQuery({
    queryKey: ["price", coinId],
    queryFn: ({signal}) => getPrice(coinId, signal),
    enabled: options?.enabled ?? true,
    staleTime: PRICE_STALE_TIME,
    gcTime: PRICE_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}
