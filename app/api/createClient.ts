/**
 * Create Aptos client for route loaders.
 * Used to create a client based on network from URL search params or cookies.
 */
import {AptosConfig, Network as SdkNetwork} from "@aptos-labs/ts-sdk";
import Cookies from "js-cookie";
import {aptosSdkClientConfig} from "../lib/aptosGatewayAuth";
import {
  defaultNetworkName,
  getApiKey,
  getGraphqlURI,
  getServerApiKey,
  isValidNetworkName,
  type NetworkName,
  networks,
} from "../lib/constants";
import {
  getGeomiDevApiKeyOverride,
  normalizeGeomiDevApiKeyOverride,
} from "../settings";
import {AptosSdkClient} from "./aptosSdkClient";

const NETWORK_COOKIE_NAME = "network";

/**
 * Get network name from search params or cookies.
 * Note: "local" network is only valid on the client side - the server cannot
 * reach the user's local machine. During SSR, we fall back to the default network
 * and let the client reconnect to local after hydration.
 */
export function getNetworkFromSearch(
  search: Record<string, string | undefined>,
): NetworkName {
  const isServer = typeof window === "undefined";

  // Check URL search param first
  if (search?.network && isValidNetworkName(search.network)) {
    // "local" network only works client-side - server can't reach user's localhost
    if (search.network === "local" && isServer) {
      return defaultNetworkName;
    }
    return search.network;
  }

  // Fall back to cookie (only on client)
  if (!isServer) {
    const cookie = Cookies.get(NETWORK_COOKIE_NAME);
    if (cookie && isValidNetworkName(cookie)) {
      return cookie;
    }
  }

  return defaultNetworkName;
}

/**
 * Create an Aptos v2 client for the given network.
 */
export function createAptosClient(
  networkName: NetworkName,
  apiKeyOverride?: string,
): AptosSdkClient {
  const nodeUrl = networks[networkName];
  const apiKey =
    typeof window === "undefined"
      ? getServerApiKey(networkName)
      : getApiKey(
          networkName,
          apiKeyOverride ?? getGeomiDevApiKeyOverride(networkName),
        );
  const indexerUri = getGraphqlURI(networkName);

  // Map network name to SDK Network enum
  let network: SdkNetwork;
  switch (networkName) {
    case "mainnet":
      network = SdkNetwork.MAINNET;
      break;
    case "testnet":
      network = SdkNetwork.TESTNET;
      break;
    case "devnet":
      network = SdkNetwork.DEVNET;
      break;
    default:
      network = SdkNetwork.CUSTOM;
  }

  const config = new AptosConfig({
    network,
    fullnode: nodeUrl,
    indexer: indexerUri,
    clientConfig: aptosSdkClientConfig(apiKey),
    // Disable SDK automatic archive retry: archive hosts reject gateway API keys
    // with 401, which would mask the fullnode's 410 and break watermark seeding.
    // Explorer handles archival recovery explicitly without credentials.
    archivalFallback: false,
  });

  return new AptosSdkClient(config);
}

// Cache clients to avoid recreating them
const clientCache = new Map<string, AptosSdkClient>();

function getClientCacheKey(networkName: NetworkName, apiKeyOverride?: string) {
  return `${networkName}:${normalizeGeomiDevApiKeyOverride(apiKeyOverride)}`;
}

export function clearCachedSearchClients() {
  clientCache.clear();
}

/**
 * Get a cached Aptos client for the given network.
 */
export function getCachedClient(networkName: NetworkName): AptosSdkClient {
  const apiKeyOverride =
    typeof window === "undefined"
      ? undefined
      : getGeomiDevApiKeyOverride(networkName);
  const cacheKey = getClientCacheKey(networkName, apiKeyOverride);

  if (!clientCache.has(cacheKey)) {
    clientCache.set(cacheKey, createAptosClient(networkName, apiKeyOverride));
  }
  // biome-ignore lint/style/noNonNullAssertion: guaranteed by the .has() check above
  return clientCache.get(cacheKey)!;
}

/**
 * Get an Aptos client from route search params.
 * Useful in route loaders.
 */
export function getClientFromSearch(
  search: Record<string, string | undefined>,
): AptosSdkClient {
  const networkName = getNetworkFromSearch(search);
  return getCachedClient(networkName);
}
