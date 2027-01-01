import {useQuery} from "@tanstack/react-query";
import {NameType} from "../../components/TitleHashButton";
import {
  getKnownAddresses,
  getScamAddresses,
  type NetworkName,
} from "../../constants";
import {isRateLimitLike} from "../../context/rate-limit/rateLimitEvents";
import {getCachedV2Client, useNetworkName} from "../../global-config";
import {
  getLocalStorageWithExpiry,
  setLocalStorageWithExpiry,
  tryStandardizeAddress,
} from "../../utils";
import type {ResponseError} from "../client";

// ANS names rarely change - cache positive hits for 30 minutes and misses for 5 minutes
const TTL = 30 * 60 * 1000; // 30 minutes
const NEGATIVE_TTL = 5 * 60 * 1000; // 5 minutes
const ANS_BATCH_WINDOW_MS = 25;
const ANS_BATCH_MAX_SIZE = 50;

const BATCH_ANS_NAMES_QUERY = `
  query BatchAnsNames(
    $addresses: [String!]!
    $expiration_timestamp: timestamp!
  ) {
    primary: current_aptos_names(
      distinct_on: [registered_address]
      where: {
        registered_address: {_in: $addresses}
        is_primary: {_eq: true}
        expiration_timestamp: {_gte: $expiration_timestamp}
      }
      order_by: [{registered_address: asc}]
    ) {
      domain
      subdomain
      registered_address
    }
    owned: current_aptos_names(
      distinct_on: [owner_address]
      where: {
        owner_address: {_in: $addresses}
        expiration_timestamp: {_gte: $expiration_timestamp}
      }
      order_by: [{owner_address: asc}, {is_primary: desc}]
    ) {
      domain
      subdomain
      owner_address
    }
  }
`;

type AnsRow = {
  domain: string;
  subdomain?: string | null;
  registered_address?: string | null;
  owner_address?: string | null;
};

type BatchAnsResponse = {
  primary?: AnsRow[];
  owned?: AnsRow[];
};

type ResolvedAnsPair = {
  primary: string | null;
  owned: string | null;
};

type PendingBatchEntry = {
  resolve: (value: ResolvedAnsPair) => void;
  reject: (error: unknown) => void;
};

type NetworkBatchState = {
  entries: Map<string, PendingBatchEntry[]>;
  timer: ReturnType<typeof setTimeout> | null;
};

const ansLookupInFlight = new Map<string, Promise<string | null>>();
const ansMemoryCache = new Map<
  string,
  {value: string | null; expiresAt: number}
>();
const pendingBatches = new Map<NetworkName, NetworkBatchState>();

export function resetAnsLookupInFlight(): void {
  ansLookupInFlight.clear();
  ansMemoryCache.clear();
  for (const batch of pendingBatches.values()) {
    if (batch.timer !== null) {
      clearTimeout(batch.timer);
    }
  }
  pendingBatches.clear();
}

function isAnsSupportedNetwork(network: NetworkName): boolean {
  return network === "testnet" || network === "mainnet";
}

function formatAnsRow(row: AnsRow | undefined): string | null {
  if (!row?.domain) return null;
  return row.subdomain ? `${row.subdomain}.${row.domain}` : row.domain;
}

function readNegativeCache(
  networkName: NetworkName,
  standardizedAddress: string,
  isValidator: boolean,
): boolean {
  const missKey = `${networkName}:${standardizedAddress}:ans-miss:${isValidator ? "1" : "0"}`;
  return getLocalStorageWithExpiry<boolean>(missKey) === true;
}

function writeNegativeCache(
  networkName: NetworkName,
  standardizedAddress: string,
  isValidator: boolean,
): void {
  const missKey = `${networkName}:${standardizedAddress}:ans-miss:${isValidator ? "1" : "0"}`;
  setLocalStorageWithExpiry(missKey, true, NEGATIVE_TTL);
}

async function flushAnsBatch(
  networkName: NetworkName,
  entries: Map<string, PendingBatchEntry[]>,
): Promise<void> {
  const addresses = Array.from(entries.keys());
  if (addresses.length === 0) return;

  const client = getCachedV2Client(networkName);
  const resolved = new Map<string, ResolvedAnsPair>();

  let batchFailure: unknown;

  try {
    const data = await client.queryIndexer<BatchAnsResponse>({
      query: {
        query: BATCH_ANS_NAMES_QUERY,
        variables: {
          addresses,
          expiration_timestamp: new Date().toISOString(),
        },
      },
    });

    const primaryByAddress = new Map<string, string>();
    for (const row of data?.primary ?? []) {
      const std = row.registered_address
        ? tryStandardizeAddress(row.registered_address)
        : undefined;
      const formatted = formatAnsRow(row);
      if (std && formatted && !primaryByAddress.has(std)) {
        primaryByAddress.set(std, formatted);
      }
    }

    const ownedByAddress = new Map<string, string>();
    for (const row of data?.owned ?? []) {
      const std = row.owner_address
        ? tryStandardizeAddress(row.owner_address)
        : undefined;
      const formatted = formatAnsRow(row);
      if (std && formatted && !ownedByAddress.has(std)) {
        ownedByAddress.set(std, formatted);
      }
    }

    for (const addr of addresses) {
      resolved.set(addr, {
        primary: primaryByAddress.get(addr) ?? null,
        owned: ownedByAddress.get(addr) ?? null,
      });
    }
  } catch (error) {
    // Only fall back to REST getPrimaryName for a single-address lookup when
    // the indexer fails with a non-rate-limit error (avoid fanning out on batches).
    if (addresses.length === 1 && !isRateLimitLike(error)) {
      const addr = addresses[0];
      try {
        const primaryName = await client.getPrimaryName({address: addr});
        resolved.set(addr, {primary: primaryName ?? null, owned: null});
      } catch (fallbackError) {
        console.error(
          "ERROR! Couldn't find ANS name for %s on %s",
          addr,
          networkName,
          fallbackError,
          typeof fallbackError,
        );
        batchFailure = fallbackError;
      }
    } else {
      console.error(
        "ERROR! Couldn't resolve batched ANS names on %s",
        networkName,
        error,
        typeof error,
      );
      batchFailure = error;
    }
  }

  if (batchFailure !== undefined) {
    for (const waiters of entries.values()) {
      for (const waiter of waiters) {
        waiter.reject(batchFailure);
      }
    }
    return;
  }

  for (const [addr, waiters] of entries.entries()) {
    const pair = resolved.get(addr) ?? {primary: null, owned: null};
    for (const waiter of waiters) {
      waiter.resolve(pair);
    }
  }
}

function enqueueAnsBatchLookup(
  networkName: NetworkName,
  standardizedAddress: string,
): Promise<ResolvedAnsPair> {
  return new Promise<ResolvedAnsPair>((resolve, reject) => {
    let batch = pendingBatches.get(networkName);
    if (!batch) {
      batch = {entries: new Map(), timer: null};
      pendingBatches.set(networkName, batch);
    }

    const waiters = batch.entries.get(standardizedAddress);
    if (waiters) {
      waiters.push({resolve, reject});
    } else {
      batch.entries.set(standardizedAddress, [{resolve, reject}]);
    }

    if (batch.entries.size >= ANS_BATCH_MAX_SIZE) {
      if (batch.timer !== null) {
        clearTimeout(batch.timer);
      }
      const ready = batch.entries;
      pendingBatches.delete(networkName);
      void flushAnsBatch(networkName, ready);
      return;
    }

    if (batch.timer === null) {
      batch.timer = setTimeout(() => {
        const current = pendingBatches.get(networkName);
        if (!current) return;
        pendingBatches.delete(networkName);
        void flushAnsBatch(networkName, current.entries);
      }, ANS_BATCH_WINDOW_MS);
    }
  });
}

// this function will return null if ANS name not found to prevent useQuery complaining about undefined return
// source for full context: https://tanstack.com/query/v4/docs/react/guides/migrating-to-react-query-4#undefined-is-an-illegal-cache-value-for-successful-queries
async function genANSName(
  address: string,
  shouldCache: boolean,
  networkName: NetworkName,
  isValidator: boolean,
): Promise<string | null> {
  if (!isAnsSupportedNetwork(networkName)) {
    return null;
  }

  const standardizedAddress = tryStandardizeAddress(address);
  if (!standardizedAddress) {
    return null;
  }
  const cacheKey = `${networkName}:${standardizedAddress}:name`;
  const inFlightKey = `${networkName}:${standardizedAddress}:${isValidator ? "1" : "0"}`;

  const memEntry = ansMemoryCache.get(inFlightKey);
  if (memEntry && Date.now() < memEntry.expiresAt) {
    if (memEntry.value && shouldCache) {
      setLocalStorageWithExpiry(cacheKey, memEntry.value, TTL);
    }
    return memEntry.value;
  }

  if (readNegativeCache(networkName, standardizedAddress, isValidator)) {
    ansMemoryCache.set(inFlightKey, {
      value: null,
      expiresAt: Date.now() + NEGATIVE_TTL,
    });
    return null;
  }

  const existing = ansLookupInFlight.get(inFlightKey);
  if (existing) {
    const resolved = await existing;
    if (resolved && shouldCache) {
      setLocalStorageWithExpiry(cacheKey, resolved, TTL);
    }
    return resolved;
  }

  const lookupPromise = enqueueAnsBatchLookup(networkName, standardizedAddress)
    .then((pair) => {
      if (pair.primary) return pair.primary;
      if (isValidator) return null;
      return pair.owned;
    })
    .finally(() => {
      ansLookupInFlight.delete(inFlightKey);
    });

  ansLookupInFlight.set(inFlightKey, lookupPromise);

  const resolvedName = await lookupPromise;
  ansMemoryCache.set(inFlightKey, {
    value: resolvedName,
    expiresAt: Date.now() + (resolvedName ? TTL : NEGATIVE_TTL),
  });
  if (resolvedName) {
    if (shouldCache) {
      setLocalStorageWithExpiry(cacheKey, resolvedName, TTL);
    }
  } else {
    writeNegativeCache(networkName, standardizedAddress, isValidator);
  }
  return resolvedName;
}

export function useGetNameFromAddress(
  address: string,
  shouldCache = false,
  isValidator = false,
  nameType = NameType.ANY,
  options?: {enabled?: boolean},
) {
  const networkName = useNetworkName();
  const standardizedAddress = tryStandardizeAddress(address);
  const cacheKey = standardizedAddress
    ? `${networkName}:${standardizedAddress}:name`
    : null;
  const isEnabled = (options?.enabled ?? true) && !!standardizedAddress;

  const queryResult = useQuery<string | null, ResponseError>({
    queryKey: [
      "ANSName",
      standardizedAddress ?? address,
      networkName,
      nameType,
      isValidator,
    ],
    // ANS names rarely change - cache for 30 minutes
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000, // Keep in cache for 1 hour
    refetchOnWindowFocus: false,
    enabled: isEnabled,
    queryFn: () => {
      if (!standardizedAddress) {
        return null;
      }
      const lowercaseStandardizedAddress = standardizedAddress.toLowerCase();
      if (nameType !== NameType.ANS) {
        const knownName =
          getKnownAddresses(networkName)[lowercaseStandardizedAddress];
        if (knownName) {
          return knownName;
        }
        const scamName =
          getScamAddresses(networkName)[lowercaseStandardizedAddress];
        if (scamName) {
          return scamName;
        }

        // Change cache key specifically to invalidate all previous cached keys
        const cachedName = cacheKey
          ? getLocalStorageWithExpiry(cacheKey)
          : null;
        if (cachedName) {
          return cachedName;
        }
        if (nameType === NameType.LABEL) {
          return null;
        }
      }
      // Ensure there's always .apt at the end
      return genANSName(address, shouldCache, networkName, isValidator).then(
        (name) => (name ? `${name}.apt` : null),
      );
    },
  });

  return queryResult.data ?? undefined;
}

export function useGetAddressFromName(name: string) {
  const networkName = useNetworkName();
  // Normalize name for consistent caching (ANS names are case-insensitive)
  const normalizedName = name.toLowerCase();

  return useQuery<string | null, ResponseError>({
    queryKey: ["ANSAddress", normalizedName, networkName],
    // ANS addresses rarely change - cache for 30 minutes
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000, // Keep in cache for 1 hour
    refetchOnWindowFocus: false,
    enabled: normalizedName.endsWith(".apt"),
    queryFn: async (): Promise<string | null> => {
      if (!normalizedName?.endsWith(".apt")) {
        return null;
      }

      if (!isAnsSupportedNetwork(networkName)) {
        return null;
      }

      try {
        const cleanName = normalizedName.endsWith(".apt")
          ? normalizedName.slice(0, -4)
          : normalizedName;
        const client = getCachedV2Client(networkName);
        const ansName = await client.getName({
          name: `${cleanName}.apt`,
        });
        const address = ansName?.registered_address ?? ansName?.owner_address;
        return address ? (tryStandardizeAddress(address) ?? null) : null;
      } catch (error) {
        console.error(
          "ERROR! Couldn't resolve ANS name %s on %s",
          name,
          networkName,
          error,
        );
        return null;
      }
    },
  });
}
