import {useMemo} from "react";
import type {Types} from "~/types/aptos";
import {useAccountHasConfidentialStores} from "../../../api/hooks/useAccountHasConfidentialStores";
import {useGetAllAccountCoins} from "../../../api/hooks/useGetAccountCoins";
import {useGetCoinList} from "../../../api/hooks/useGetCoinList";
import {useGetPrice} from "../../../api/hooks/useGetPrice";
import EmptyTabContent from "../../../components/IndividualPageContent/EmptyTabContent";
import {useNetworkName} from "../../../global-config/GlobalConfig";
import {
  type CoinDescriptionPlusAmount,
  CoinsTable,
} from "../Components/CoinsTable";
import {
  computePortfolioUsdSummary,
  parseAccountCoins,
} from "../utils/portfolioUsd";

type TokenTabsProps = {
  address: string;
  resourceData: Types.MoveResource[] | undefined;
};

export default function CoinsTab({address}: TokenTabsProps) {
  const networkName = useNetworkName();
  const {data: coinData, isLoading: coinDataLoading} = useGetCoinList();
  const {data: aptPriceUsd} = useGetPrice("aptos", {
    enabled: networkName === "mainnet",
  });

  const {isLoading, error, data} = useGetAllAccountCoins(address);

  const coins = data ?? [];

  const parsedCoins = useMemo((): CoinDescriptionPlusAmount[] => {
    return parseAccountCoins(coins, coinData?.data ?? []);
  }, [coins, coinData?.data]);

  const portfolioSummary = useMemo(
    () =>
      computePortfolioUsdSummary(parsedCoins, networkName, aptPriceUsd ?? null),
    [parsedCoins, networkName, aptPriceUsd],
  );

  const faKeysForConfidential = useMemo(
    () =>
      parsedCoins
        .map((c) => c.confidentialMetadataKey)
        .filter((k): k is string => Boolean(k)),
    [parsedCoins],
  );

  const {getConfidentialStore} = useAccountHasConfidentialStores(
    address,
    faKeysForConfidential,
  );

  if (isLoading) {
    return null;
  }

  if (error) {
    console.error(error);
    return null;
  }

  if (coins.length === 0) {
    return <EmptyTabContent />;
  }

  return (
    <CoinsTable
      coins={parsedCoins}
      getConfidentialStore={getConfidentialStore}
      coinDataLoading={coinDataLoading}
      portfolioSummary={portfolioSummary}
    />
  );
}
