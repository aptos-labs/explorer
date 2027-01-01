import {useViewFunction} from "./useViewFunction";

export function useGetCoinPairedFa(coinType: string): {
  isLoading: boolean;
  data: string | null;
} {
  const {isLoading, data} = useViewFunction(
    "0x1::coin::paired_metadata",
    [coinType],
    [],
    {
      enabled: Boolean(coinType),
      // Coin <-> FA pairing is immutable on-chain
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 24 * 60 * 60 * 1000,
    },
  );

  if (data !== undefined) {
    const mappedData = data as [{vec: [{inner: string}]}];
    const val = mappedData[0]?.vec[0];
    if (val !== undefined && val !== null) {
      return {isLoading, data: val.inner};
    }
  }

  return {isLoading, data: null};
}
