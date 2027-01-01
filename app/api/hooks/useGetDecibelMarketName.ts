import {useQuery} from "@tanstack/react-query";
import {
  useAptosClient,
  useNetworkName,
  useNetworkValue,
} from "../../global-config";
import type {NetworkName} from "../../lib/constants";
import {DECIBEL_CONTRACTS} from "../../utils/decibel";
import {isNotFoundError} from "../client";

const PERP_MARKET_CONFIG_TYPE = "::perp_market_config::PerpMarketConfiguration";

const PRICE_DECIMALS = 6;

export type DecibelMarketConfig = {
  name: string | undefined;
  baseAsset: string | undefined;
  quoteAsset: string | undefined;
  szDecimals: number;
  priceDecimals: number;
};

type PerpMarketConfigResource = {
  info?: {name?: string};
  precision?: {
    sz_precision?: {decimals?: number};
    ticker_size?: string;
  };
};

export function getDecibelContractsForNetwork(
  networkName: NetworkName,
): readonly string[] {
  if (networkName === "mainnet") {
    return [DECIBEL_CONTRACTS[0]];
  }
  if (networkName === "testnet") {
    return [DECIBEL_CONTRACTS[1]];
  }
  return DECIBEL_CONTRACTS;
}

export function fetchMarketConfig(
  aptosClient: Pick<ReturnType<typeof useAptosClient>, "getAccountResource">,
  marketAddress: string,
  networkName: NetworkName = "mainnet",
): () => Promise<DecibelMarketConfig> {
  const contracts = getDecibelContractsForNetwork(networkName);
  return async () => {
    for (const addr of contracts) {
      try {
        const resource = await aptosClient.getAccountResource(
          marketAddress,
          `${addr}${PERP_MARKET_CONFIG_TYPE}`,
        );
        const data = resource.data as PerpMarketConfigResource;
        const name = data?.info?.name ?? undefined;
        const szDec = data?.precision?.sz_precision?.decimals;
        const [baseAsset, quoteAsset] = name?.includes("/")
          ? name.split("/", 2)
          : [undefined, undefined];
        return {
          name,
          baseAsset,
          quoteAsset,
          szDecimals: szDec ?? 0,
          priceDecimals: PRICE_DECIMALS,
        };
      } catch (error) {
        if (!isNotFoundError(error)) {
          // Rethrow 429/5xx/network failures so staleTime: Infinity is not poisoned.
          throw error;
        }
        // Resource not found under this contract — try next contract if any.
      }
    }
    return {
      name: undefined,
      baseAsset: undefined,
      quoteAsset: undefined,
      szDecimals: 0,
      priceDecimals: PRICE_DECIMALS,
    };
  };
}

export function useGetDecibelMarketName(marketAddress: string): {
  isLoading: boolean;
  data: string | undefined;
} {
  const config = useGetDecibelMarketConfig(marketAddress);
  return {isLoading: config.isLoading, data: config.data?.name};
}

export function useGetDecibelMarketConfig(marketAddress: string): {
  isLoading: boolean;
  data: DecibelMarketConfig | undefined;
} {
  const aptosClient = useAptosClient();
  const networkName = useNetworkName();
  const networkValue = useNetworkValue();

  const query = useQuery({
    queryKey: ["decibelMarketConfig", marketAddress, networkValue],
    queryFn: fetchMarketConfig(aptosClient, marketAddress, networkName),
    enabled: !!marketAddress,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return {isLoading: query.isLoading, data: query.data ?? undefined};
}
