import {Network} from "@aptos-labs/ts-sdk";
import {useEffect, useMemo, useState} from "react";
import type {Types} from "~/types/aptos";
import {useAccountHasConfidentialStores} from "../../../api/hooks/useAccountHasConfidentialStores";
import {
  useGetAccountNonZeroCoins,
  useGetAllAccountCoins,
} from "../../../api/hooks/useGetAccountCoins";
import {useGetCoinList} from "../../../api/hooks/useGetCoinList";
import {useGetPrice} from "../../../api/hooks/useGetPrice";
import EmptyTabContent from "../../../components/IndividualPageContent/EmptyTabContent";
import {verifiedLevel} from "../../../components/Table/VerifiedCell";
import {useNetworkName} from "../../../global-config/GlobalConfig";
import {
  type CoinDescriptionPlusAmount,
  CoinsTable,
  CoinVerificationFilterType,
  matchesCoinVerificationFilter,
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
  const [showZeroBalance, setShowZeroBalance] = useState(false);
  const [verificationFilter, setVerificationFilter] =
    useState<CoinVerificationFilterType>(
      networkName === Network.MAINNET
        ? CoinVerificationFilterType.VERIFIED
        : CoinVerificationFilterType.NONE,
    );

  useEffect(() => {
    setVerificationFilter(
      networkName === Network.MAINNET
        ? CoinVerificationFilterType.VERIFIED
        : CoinVerificationFilterType.NONE,
    );
  }, [networkName]);

  const {data: coinData, isLoading: coinDataLoading} = useGetCoinList();
  const {data: aptPriceUsd} = useGetPrice("aptos", {
    enabled: networkName === "mainnet",
  });

  // Share the cached non-zero balances query from BalanceCard by default;
  // only paginate zero-balance holdings when the user enables "Show 0 balance".
  const nonZeroQuery = useGetAccountNonZeroCoins(address, {
    enabled: !showZeroBalance,
  });
  const allCoinsQuery = useGetAllAccountCoins(address, {
    enabled: showZeroBalance,
  });
  const activeQuery = showZeroBalance ? allCoinsQuery : nonZeroQuery;
  const {isLoading, error, data} = activeQuery;

  const coins = data ?? [];

  const parsedCoins = useMemo((): CoinDescriptionPlusAmount[] => {
    return parseAccountCoins(coins, coinData?.data ?? []);
  }, [coins, coinData?.data]);

  const portfolioSummary = useMemo(
    () =>
      computePortfolioUsdSummary(parsedCoins, networkName, aptPriceUsd ?? null),
    [parsedCoins, networkName, aptPriceUsd],
  );

  // Only probe confidential stores for coins matching the active verification
  // filter so hidden unverified/spam assets don't trigger per-row RPC view storms.
  const faKeysForConfidential = useMemo(
    () =>
      parsedCoins
        .filter((coin) => {
          const level = verifiedLevel(
            {
              id: coin.tokenAddress ?? coin.faAddress ?? "Unknown",
              known: coin.chainId !== 0,
              isBanned: coin.isBanned,
              isInPanoraTokenList: coin.isInPanoraTokenList,
              symbol: coin?.panoraSymbol ?? coin.symbol,
            },
            networkName,
          ).level;
          return matchesCoinVerificationFilter(level, verificationFilter);
        })
        .map((c) => c.confidentialMetadataKey)
        .filter((k): k is string => Boolean(k)),
    [parsedCoins, networkName, verificationFilter],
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

  if (showZeroBalance && coins.length === 0) {
    return <EmptyTabContent />;
  }

  return (
    <CoinsTable
      coins={parsedCoins}
      getConfidentialStore={getConfidentialStore}
      coinDataLoading={coinDataLoading}
      portfolioSummary={portfolioSummary}
      showZeroBalance={showZeroBalance}
      onShowZeroBalanceChange={setShowZeroBalance}
      verificationFilter={verificationFilter}
      onVerificationFilterChange={setVerificationFilter}
    />
  );
}
