import type {CoinData} from "../../pages/Coin/Components/CoinData";
import {useGetAccountResource} from "./useGetAccountResource";

export function useGetCoinMetadata(
  coinType: string,
  options?: {enabled?: boolean},
): {
  isLoading: boolean;
  data: CoinData | null;
} {
  const coinAddress = coinType.includes("::")
    ? coinType.split("::")[0]
    : undefined;
  const isEnabled =
    Boolean(coinAddress && coinType) && (options?.enabled ?? true);

  const {data, isLoading} = useGetAccountResource(
    coinAddress,
    `0x1::coin::CoinInfo<${coinType}>`,
    undefined,
    {enabled: isEnabled},
  );

  if (data) {
    const val = data as CoinData;
    if (val !== undefined && val !== null) {
      return {isLoading, data: val};
    }
  }

  return {isLoading, data: null};
}
