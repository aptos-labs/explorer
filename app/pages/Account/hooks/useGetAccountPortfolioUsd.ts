import {useMemo} from "react";
import {useGetAccountNonZeroCoins} from "../../../api/hooks/useGetAccountCoins";
import {useGetCoinList} from "../../../api/hooks/useGetCoinList";
import {useGetPrice} from "../../../api/hooks/useGetPrice";
import {useGetIsGraphqlClientSupported} from "../../../api/hooks/useGraphqlClient";
import {useNetworkName} from "../../../global-config/GlobalConfig";
import {
  computePortfolioUsdSummary,
  type PortfolioUsdSummary,
  parseAccountCoins,
} from "../utils/portfolioUsd";

export type AccountPortfolioUsdResult = {
  summary: PortfolioUsdSummary;
  aptPriceUsd: number | null;
  isLoading: boolean;
  isError: boolean;
};

/**
 * Computes Total Portfolio USD across Mainnet verified and recognized coins/FAs.
 * Non-blocking and strictly gated to Mainnet + GraphQL-enabled networks.
 */
export function useGetAccountPortfolioUsd(
  address: string,
): AccountPortfolioUsdResult {
  const networkName = useNetworkName();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();
  const isMainnet = networkName === "mainnet";
  const enabled = isMainnet && isGraphqlSupported && Boolean(address);

  const coinsQuery = useGetAccountNonZeroCoins(address, {enabled});
  const hasNonZeroCoins = (coinsQuery.data?.length ?? 0) > 0;
  const coinListQuery = useGetCoinList({
    enabled: enabled && hasNonZeroCoins,
  });
  const aptPriceQuery = useGetPrice("aptos", {enabled: isMainnet});
  const aptPriceUsd = aptPriceQuery.data ?? null;

  const summary = useMemo(() => {
    if (!enabled || !coinsQuery.data) {
      return {
        totalUsd: null,
        pricedAssetCount: 0,
        eligibleAssetCount: 0,
        shareByAssetKey: {},
      };
    }
    const parsedCoins = parseAccountCoins(
      coinsQuery.data,
      coinListQuery.data?.data ?? [],
    );
    return computePortfolioUsdSummary(parsedCoins, networkName, aptPriceUsd);
  }, [
    enabled,
    coinsQuery.data,
    coinListQuery.data?.data,
    networkName,
    aptPriceUsd,
  ]);

  return {
    summary,
    aptPriceUsd,
    isLoading:
      enabled &&
      (coinsQuery.isLoading ||
        (coinListQuery.isFetching && !coinListQuery.data)),
    isError: enabled && coinsQuery.isError,
  };
}
