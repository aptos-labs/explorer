import {useQueries} from "@tanstack/react-query";
import {useCallback, useMemo} from "react";
import type {Types} from "~/types/aptos";
import {useAptosClient, useNetworkValue} from "../../global-config";
import {isValidAccountAddress} from "../../pages/utils";
import {tryStandardizeAddress} from "../../utils";
import {view} from "../index";
import {parseConfidentialStoreBool} from "./confidentialAssetViews";

export const MAX_CONCURRENT_CONFIDENTIAL_VIEWS = 5;

let activeConfidentialViews = 0;
const confidentialViewQueue: Array<() => void> = [];

export async function runWithConfidentialViewConcurrencyLimit<T>(
  fn: () => Promise<T>,
  limit: number = MAX_CONCURRENT_CONFIDENTIAL_VIEWS,
): Promise<T> {
  if (activeConfidentialViews >= limit) {
    await new Promise<void>((resolve) => {
      confidentialViewQueue.push(resolve);
    });
  }
  activeConfidentialViews += 1;
  try {
    return await fn();
  } finally {
    activeConfidentialViews -= 1;
    const next = confidentialViewQueue.shift();
    next?.();
  }
}

export type ConfidentialStoreQueryState = {
  pending: boolean;
  hasStore: boolean | undefined;
};

/**
 * Whether each FA metadata address has a `ConfidentialStore` for `userAddress`
 * (`0x1::confidential_asset::has_confidential_store`).
 */
export function useAccountHasConfidentialStores(
  userAddress: string,
  faMetadataAddresses: string[],
): {
  getConfidentialStore: (
    metadataAddress: string | null | undefined,
  ) => ConfidentialStoreQueryState;
} {
  const aptosClient = useAptosClient();
  const networkValue = useNetworkValue();
  const standardizedUser = tryStandardizeAddress(userAddress);

  // Cap at 20 to avoid a large fan-out of per-asset view calls that can trip
  // upstream rate limits on accounts with many different token types.
  const MAX_CONFIDENTIAL_QUERIES = 20;
  const dedupedFa = useMemo(
    () =>
      [...new Set(faMetadataAddresses)]
        .filter((a) => isValidAccountAddress(a))
        .slice(0, MAX_CONFIDENTIAL_QUERIES),
    [faMetadataAddresses],
  );

  const queryResults = useQueries({
    queries: dedupedFa.map((fa) => {
      const standardizedFa = tryStandardizeAddress(fa) ?? fa;
      const request: Types.ViewRequest = {
        function: "0x1::confidential_asset::has_confidential_store",
        type_arguments: [],
        arguments: [standardizedUser ?? userAddress, standardizedFa],
      };
      return {
        queryKey: [
          "hasConfidentialStore",
          standardizedUser ?? userAddress,
          standardizedFa,
          networkValue,
        ],
        queryFn: () =>
          runWithConfidentialViewConcurrencyLimit(() =>
            view(request, aptosClient),
          ),
        enabled: Boolean(standardizedUser) && isValidAccountAddress(fa),
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        select: (data: Types.MoveValue[]) => parseConfidentialStoreBool(data),
      };
    }),
  });

  const storeStateByFaKey = useMemo(() => {
    const m = new Map<string, ConfidentialStoreQueryState>();
    dedupedFa.forEach((fa, i) => {
      const q = queryResults[i];
      const key = tryStandardizeAddress(fa) ?? fa;
      m.set(key, {
        // Treat errors as pending so zero-balance rows aren't incorrectly
        // filtered out when the view call fails transiently.
        pending: q.isPending || q.isLoading || q.isError,
        hasStore: q.isError ? undefined : q.data,
      });
    });
    return m;
  }, [dedupedFa, queryResults]);

  const getConfidentialStore = useCallback(
    (
      metadataAddress: string | null | undefined,
    ): ConfidentialStoreQueryState => {
      if (!metadataAddress || !standardizedUser) {
        return {pending: false, hasStore: undefined};
      }
      const key = tryStandardizeAddress(metadataAddress) ?? metadataAddress;
      return storeStateByFaKey.get(key) ?? {pending: false, hasStore: false};
    },
    [storeStateByFaKey, standardizedUser],
  );

  return {getConfidentialStore};
}
