import {useQueryClient} from "@tanstack/react-query";
import {useMemo} from "react";
import {
  getNonZeroCoinsQueryKey,
  NON_ZERO_COINS_MAX_PAGES,
  NON_ZERO_COINS_PAGE_SIZE,
  useGetAccountNonZeroCoins,
} from "../../../api/hooks/useGetAccountCoins";
import {useGetCoinList} from "../../../api/hooks/useGetCoinList";
import {useGetPrice} from "../../../api/hooks/useGetPrice";
import {useGetIsGraphqlClientSupported} from "../../../api/hooks/useGraphqlClient";
import {
  useNetworkName,
  useNetworkValue,
} from "../../../global-config/GlobalConfig";
import {tryStandardizeAddress} from "../../../utils";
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
  /**
   * True when the query was capped below `NON_ZERO_COINS_MAX_PAGES` (e.g. single
   * page on non-`coins` tabs) and the account filled that cap, meaning more
   * non-zero holdings may exist on subsequent pages.
   */
  isPartial?: boolean;
};

/**
 * Computes Total Portfolio USD across Mainnet verified and recognized coins/FAs.
 * Non-blocking and strictly gated to Mainnet + GraphQL-enabled networks.
 */
export function useGetAccountPortfolioUsd(
  address: string,
  options?: {maxPages?: number},
): AccountPortfolioUsdResult {
  const queryClient = useQueryClient();
  const networkName = useNetworkName();
  const networkValue = useNetworkValue();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();
  const isMainnet = networkName === "mainnet";
  const enabled = isMainnet && isGraphqlSupported && Boolean(address);
  const requestedMaxPages = options?.maxPages ?? NON_ZERO_COINS_MAX_PAGES;

  const coinsQuery = useGetAccountNonZeroCoins(address, {
    enabled,
    maxPages: requestedMaxPages,
  });
  const hasNonZeroCoins = (coinsQuery.data?.length ?? 0) > 0;
  const coinListQuery = useGetCoinList({
    enabled: enabled && hasNonZeroCoins,
  });
  const aptPriceQuery = useGetPrice("aptos", {enabled: isMainnet});
  const aptPriceUsd = aptPriceQuery.data ?? null;

  const standardizedAddress = tryStandardizeAddress(address);
  const hasFullCache =
    requestedMaxPages >= NON_ZERO_COINS_MAX_PAGES ||
    queryClient.getQueryData(
      getNonZeroCoinsQueryKey(standardizedAddress ?? address, networkValue),
    ) !== undefined;
  const isPartial =
    enabled &&
    !hasFullCache &&
    (coinsQuery.data?.length ?? 0) >=
      requestedMaxPages * NON_ZERO_COINS_PAGE_SIZE;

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
    isPartial,
  };
}
