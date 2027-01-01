import {useQuery} from "@tanstack/react-query";
import {NameType} from "../../components/TitleHashButton";
import {
  getKnownAddresses,
  getScamAddresses,
  type NetworkName,
} from "../../constants";
import {getCachedV2Client, useNetworkName} from "../../global-config";
import {
  getLocalStorageWithExpiry,
  setLocalStorageWithExpiry,
  tryStandardizeAddress,
} from "../../utils";
import type {ResponseError} from "../client";

// ANS names rarely change - cache for 30 minutes
const TTL = 30 * 60 * 1000; // 30 minutes

const ACCOUNT_FIRST_ANS_NAME_QUERY = `
  query AccountFirstAnsName(
    $owner_address: String!
    $expiration_timestamp: timestamp!
  ) {
    current_aptos_names(
      limit: 1
      where: {
        owner_address: {_eq: $owner_address}
        expiration_timestamp: {_gte: $expiration_timestamp}
      }
    ) {
      domain
      subdomain
    }
  }
`;

const ansLookupInFlight = new Map<string, Promise<string | null>>();

export function resetAnsLookupInFlight(): void {
  ansLookupInFlight.clear();
}

function isAnsSupportedNetwork(network: NetworkName): boolean {
  return network === "testnet" || network === "mainnet";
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
  const cacheKey = `${standardizedAddress}:name`;
  const inFlightKey = `${networkName}:${standardizedAddress}:${isValidator ? "1" : "0"}`;

  const existing = ansLookupInFlight.get(inFlightKey);
  if (existing) {
    const resolved = await existing;
    if (resolved && shouldCache) {
      setLocalStorageWithExpiry(cacheKey, resolved, TTL);
    }
    return resolved;
  }

  const client = getCachedV2Client(networkName);

  const lookupPromise = (async (): Promise<string | null> => {
    try {
      const primaryName = await client.getPrimaryName({
        address: standardizedAddress,
      });

      if (primaryName) {
        return primaryName;
      }

      if (isValidator) {
        return null;
      }

      const data = await client.queryIndexer<{
        current_aptos_names?: Array<{
          domain: string;
          subdomain?: string | null;
        }>;
      }>({
        query: {
          query: ACCOUNT_FIRST_ANS_NAME_QUERY,
          variables: {
            owner_address: standardizedAddress,
            expiration_timestamp: new Date().toISOString(),
          },
        },
      });
      const first = data?.current_aptos_names?.[0];
      return first
        ? first.subdomain
          ? `${first.subdomain}.${first.domain}`
          : first.domain
        : null;
    } catch (error) {
      console.error(
        "ERROR! Couldn't find ANS name for %s on %s",
        address,
        networkName,
        error,
        typeof error,
      );
      return null;
    }
  })().finally(() => {
    ansLookupInFlight.delete(inFlightKey);
  });

  ansLookupInFlight.set(inFlightKey, lookupPromise);

  const resolvedName = await lookupPromise;
  if (resolvedName && shouldCache) {
    setLocalStorageWithExpiry(cacheKey, resolvedName, TTL);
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
  const cacheKey = standardizedAddress ? `${standardizedAddress}:name` : null;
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
