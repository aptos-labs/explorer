import {useQuery} from "@tanstack/react-query";
import {useMemo} from "react";
import {getHardCodedCoins} from "../../data";
import {useNetworkName} from "../../global-config/GlobalConfig";
import type {NetworkName} from "../../lib/constants";
import {tryStandardizeAddress} from "../../utils";
import {parseRetryAfterHeader, type ResponseError} from "../client";

export type CoinDescription = {
  chainId: number; // Chain id (1 if mainnet) TODO: Handle across all of explorer to filter based on testnet / mainnet
  tokenAddress: string | null; // This is a coin address (if it exists)
  faAddress: string | null; // This is the FA address (if it exists)
  name: string; // Full name of the coin
  symbol: string; // symbol of coin
  decimals: number; // number of decimals (u8)
  bridge: string | null; // bridge name it came from if applicable
  panoraSymbol: string | null; // panora symbol (to handle bridged tokens)
  logoUrl: string; // Logo URL of the token
  websiteUrl: string | null; // Website URL of the token
  category: string; // Category of the token, which is not always filled
  panoraUI: boolean; // This is whether it shows at all on the panora UI
  isInPanoraTokenList: boolean; // This is whether it shows on panora, not usually necessary
  isBanned: boolean; // if it's banned by panora
  panoraOrderIndex?: number; // Order index in panora (doesn't look like it still applies)
  panoraIndex?: number; // Order index in panora (replaced panoraOrderIndex)
  coinGeckoId: string | null; // Pricing source info
  coinMarketCapId: number | null; // Pricing source info
  usdPrice: string | null; // Decimal string of the USD price
  panoraTags: (
    | "Native"
    | "Bridged"
    | "Emojicoin"
    | "Meme"
    | "Verified"
    | "Recognized"
    | "Unverified"
    | "Banned"
    | "InternalFA"
    | "LP"
  )[]; // Kind of coin
  native?: boolean; // Added for our own purposes, not from Panora
};

/** Hardcoded coins for a network (always available without Panora). */
export function getBaselineCoinList(
  networkName: NetworkName,
): CoinDescription[] {
  return Object.values(getHardCodedCoins(networkName));
}

function hardcodedCoinMatchesKey(coin: CoinDescription, key: string): boolean {
  const standardizedKey = tryStandardizeAddress(key);
  if (coin.tokenAddress === key) {
    return true;
  }
  if (!coin.faAddress || !standardizedKey) {
    return false;
  }
  return tryStandardizeAddress(coin.faAddress) === standardizedKey;
}

/** Panora list with network hardcoded coins prepended when missing from the API. */
export function mergePanoraWithHardcodedCoins(
  networkName: NetworkName,
  panoraCoins: CoinDescription[],
): CoinDescription[] {
  const hardCodedCoins = getHardCodedCoins(networkName);
  const hardcodedKeys = Object.keys(hardCodedCoins).filter((key) => {
    return !panoraCoins.some((coin) => hardcodedCoinMatchesKey(coin, key));
  });

  const prepend: CoinDescription[] = [];
  for (const key of hardcodedKeys) {
    prepend.push(hardCodedCoins[key]);
  }
  return prepend.concat(panoraCoins);
}

function baselineCoinListQueryData(networkName: NetworkName): {
  data: CoinDescription[];
} {
  return {data: getBaselineCoinList(networkName)};
}

const PANORA_CACHE_STORAGE_KEY = "aptos-explorer-panora-coinlist-v1";
const PANORA_COOLDOWN_STORAGE_KEY = "aptos-explorer-panora-cooldown-v1";
export const PANORA_CACHE_TTL_MS = 30 * 60 * 1000;
export const PANORA_FETCH_TIMEOUT_MS = 8_000;
export const PANORA_429_COOLDOWN_MS = 5 * 60 * 1000;
export const COIN_LIST_STALE_TIME_MS = 60 * 60 * 1000;
export const COIN_LIST_DEGRADED_STALE_TIME_MS = 60 * 1000;

let panoraCooldownUntilMs = 0;

function getPanoraCooldownUntil(): number {
  let until = panoraCooldownUntilMs;
  if (typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(PANORA_COOLDOWN_STORAGE_KEY);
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

function setPanoraCooldown(durationMs: number): void {
  const until = Date.now() + durationMs;
  panoraCooldownUntilMs = Math.max(panoraCooldownUntilMs, until);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        PANORA_COOLDOWN_STORAGE_KEY,
        String(panoraCooldownUntilMs),
      );
    } catch {
      // Ignore storage errors.
    }
  }
}

type PanoraCacheRecord = {
  cachedAt: number;
  data: CoinDescription[];
};

type CoinListQueryData = {
  data: CoinDescription[];
  isDegraded?: boolean;
};

function readPanoraCache(): PanoraCacheRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PANORA_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PanoraCacheRecord>;
    if (
      typeof parsed.cachedAt !== "number" ||
      !Array.isArray(parsed.data) ||
      parsed.data.length === 0
    ) {
      return null;
    }
    return {cachedAt: parsed.cachedAt, data: parsed.data};
  } catch {
    return null;
  }
}

function writePanoraCache(data: CoinDescription[]): void {
  if (typeof window === "undefined" || data.length === 0) return;
  try {
    const payload: PanoraCacheRecord = {cachedAt: Date.now(), data};
    window.localStorage.setItem(
      PANORA_CACHE_STORAGE_KEY,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function clearPanoraCoinListCache(): void {
  panoraCooldownUntilMs = 0;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PANORA_CACHE_STORAGE_KEY);
    window.sessionStorage.removeItem(PANORA_COOLDOWN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export async function fetchMainnetCoinList(
  signal?: AbortSignal,
): Promise<CoinListQueryData> {
  const cached = readPanoraCache();
  if (cached && Date.now() - cached.cachedAt < PANORA_CACHE_TTL_MS) {
    return {data: mergePanoraWithHardcodedCoins("mainnet", cached.data)};
  }

  if (Date.now() < getPanoraCooldownUntil()) {
    if (cached) {
      return {
        data: mergePanoraWithHardcodedCoins("mainnet", cached.data),
        isDegraded: true,
      };
    }
    return {
      data: getBaselineCoinList("mainnet"),
      isDegraded: true,
    };
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onAbort, {once: true});
  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, PANORA_FETCH_TIMEOUT_MS);

  try {
    const endPoint = "https://api.panora.exchange/tokenlist";
    const queryString = new URLSearchParams({panoraUI: "true, false"});
    const url = `${endPoint}?${queryString}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        // public key from their docs page
        "x-api-key":
          "a4^KV_EaTf4MW#ZdvgGKX#HUD^3IFEAOV_kzpIE^3BQGA8pDnrkT7JcIy#HNlLGi",
      },
      signal: controller.signal,
    });

    if (response.status === 429) {
      const retryAfter = parseRetryAfterHeader(
        response.headers?.get?.("retry-after"),
      );
      setPanoraCooldown(Math.max(PANORA_429_COOLDOWN_MS, retryAfter ?? 0));
      throw new Error("Panora tokenlist HTTP 429");
    }

    if (!response.ok) {
      throw new Error(`Panora tokenlist HTTP ${response.status}`);
    }

    const ret = (await response.json()) as {data?: unknown};
    if (!Array.isArray(ret?.data)) {
      throw new Error("Panora tokenlist returned invalid payload");
    }

    const panoraCoins = ret.data as CoinDescription[];
    writePanoraCache(panoraCoins);
    return {
      data: mergePanoraWithHardcodedCoins("mainnet", panoraCoins),
    };
  } catch {
    if (cached) {
      return {
        data: mergePanoraWithHardcodedCoins("mainnet", cached.data),
        isDegraded: true,
      };
    }
    return {
      data: getBaselineCoinList("mainnet"),
      isDegraded: true,
    };
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * Fetch coin list from Panora API with network-specific hardcoded coins
 * Note: Panora API is mainnet-only, so testnet/devnet will only show hardcoded coins
 */
export function useGetCoinList(options?: {
  retry?: number | boolean;
  enabled?: boolean;
}) {
  const networkName = useNetworkName();
  const baselineData = useMemo(
    () => baselineCoinListQueryData(networkName),
    [networkName],
  );

  return useQuery<CoinListQueryData, ResponseError>({
    queryKey: ["coinList", networkName],
    queryFn: async ({signal}): Promise<CoinListQueryData> => {
      // Only fetch from Panora on mainnet (Panora doesn't have testnet/devnet data)
      if (networkName !== "mainnet") {
        // Return only hardcoded coins for non-mainnet networks
        return {data: Object.values(getHardCodedCoins(networkName))};
      }

      return fetchMainnetCoinList(signal);
    },
    enabled: options?.enabled ?? true,
    placeholderData: baselineData,
    retry: options?.retry ?? false,
    // Coin list is static metadata - cache full Panora responses for 1 hour,
    // but retry degraded fallbacks (e.g. after a 429) after 1 minute (respecting 429 cooldown).
    staleTime: (query) =>
      query.state.data?.isDegraded
        ? COIN_LIST_DEGRADED_STALE_TIME_MS
        : COIN_LIST_STALE_TIME_MS,
    gcTime: 24 * 60 * 60 * 1000, // Keep in cache for 24 hours
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}

/**
 * Non-hook version for use outside of React components
 * Requires network name to be passed explicitly
 */
export function getCoinListForNetwork(
  networkName: NetworkName,
): CoinDescription[] {
  return getBaselineCoinList(networkName);
}
