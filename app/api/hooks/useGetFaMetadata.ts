import {type UseViewFunctionOptions, useViewFunction} from "./useViewFunction";

export type FaMetadata = {
  name: string;
  symbol: string;
  decimals: number;
  icon_uri: string;
  project_uri: string;
};

export function useGetFaMetadata(
  address: string,
  options: UseViewFunctionOptions = {},
): {
  isLoading: boolean;
  data: FaMetadata | null;
} {
  const {data, isLoading} = useViewFunction(
    "0x1::fungible_asset::metadata",
    ["0x1::object::ObjectCore"],
    [address],
    {
      gcTime: 60 * 60 * 1000,
      staleTime: 15 * 60 * 1000,
      ...options,
      enabled: Boolean(address) && (options.enabled ?? true),
    },
  );

  if (data) {
    const [val] = data as [FaMetadata];
    if (val !== undefined && val !== null) {
      return {isLoading, data: val};
    }
  }

  return {isLoading, data: null};
}
