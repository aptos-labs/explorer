import {useQuery, useQueryClient} from "@tanstack/react-query";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {tryStandardizeAddress} from "../../utils";
import type {AptosSdkClient} from "../aptosSdkClient";
import type {ResponseError} from "../client";

export const NON_ZERO_COINS_PAGE_SIZE = 100;
export const NON_ZERO_COINS_MAX_PAGES = 5;
export const NON_ZERO_COINS_STALE_TIME = 10 * 60 * 1000;
export const ALL_COINS_PAGE_SIZE = 100;
export const ALL_COINS_MAX_PAGES = 20;
export const ALL_COINS_CONCURRENCY = 3;

export function getNonZeroCoinsQueryKey(
  addressKey: string,
  networkValue: string,
  maxPages: number = NON_ZERO_COINS_MAX_PAGES,
) {
  return maxPages >= NON_ZERO_COINS_MAX_PAGES
    ? (["nonZeroCoinsQuery", addressKey, networkValue] as const)
    : (["nonZeroCoinsQuery", addressKey, maxPages, networkValue] as const);
}

const COINS_QUERY = `
    query CoinsData($owner_address: String, $limit: Int, $offset: Int) {
        current_fungible_asset_balances(
            where: {owner_address: {_eq: $owner_address}}
            limit: $limit
            offset: $offset
        ) {
            amount
            asset_type
            metadata {
                name
                decimals
                symbol
                token_standard
            }
        }
    }
`;

const NON_ZERO_COINS_QUERY = `
    query NonZeroCoinsData($owner_address: String, $limit: Int, $offset: Int) {
        current_fungible_asset_balances(
            where: {owner_address: {_eq: $owner_address}, amount: {_gt: "0"}}
            order_by: {amount: desc}
            limit: $limit
            offset: $offset
        ) {
            amount
            asset_type
            metadata {
                name
                decimals
                symbol
                token_standard
            }
        }
    }
`;

const COIN_COUNT_QUERY = `
    query GetFungibleAssetCount($address: String) {
        current_fungible_asset_balances_aggregate(
            where: {owner_address: {_eq: $address}}
        ) {
            aggregate {
                count
            }
        }
    }
`;

export function useGetAccountCoinCount(
  address: string,
  options?: {enabled?: boolean},
) {
  const sdkV2Client = useSdkV2Client();
  const standardizedAddress = tryStandardizeAddress(address);
  const networkValue = useNetworkValue();
  const isEnabled = (options?.enabled ?? true) && !!standardizedAddress;

  return useQuery<number, ResponseError>({
    queryKey: ["coinCount", standardizedAddress ?? address, networkValue],
    queryFn: async (): Promise<number> => {
      if (!standardizedAddress) {
        return 0;
      }

      const response = await sdkV2Client.queryIndexer<{
        current_fungible_asset_balances_aggregate: {aggregate: {count: number}};
      }>({
        query: {
          query: COIN_COUNT_QUERY,
          variables: {
            address: standardizedAddress,
          },
        },
      });

      return response.current_fungible_asset_balances_aggregate.aggregate.count;
    },
    enabled: isEnabled,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

export type FaBalance = {
  amount: number;
  asset_type: string;
  metadata: {
    name: string;
    decimals: number;
    symbol: string;
    token_standard: string;
  };
};

export function useGetAccountCoins(
  address: string,
  limit: number = 100,
  offset: number = 0,
) {
  const sdkV2Client = useSdkV2Client();
  const standardizedAddress = tryStandardizeAddress(address);
  const networkValue = useNetworkValue();

  return useQuery<FaBalance[], ResponseError>({
    queryKey: [
      "coinQuery",
      standardizedAddress ?? address,
      limit,
      offset,
      networkValue,
    ],
    queryFn: async (): Promise<FaBalance[]> => {
      if (!standardizedAddress) {
        return [];
      }

      const response = await sdkV2Client.queryIndexer<{
        current_fungible_asset_balances: FaBalance[];
      }>({
        query: {
          query: COINS_QUERY,
          variables: {
            owner_address: standardizedAddress,
            limit,
            offset,
          },
        },
      });

      return response.current_fungible_asset_balances;
    },
    enabled: !!standardizedAddress,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

/**
 * Fetch non-zero fungible asset balances sequentially up to `maxPages` without
 * issuing a separate `_aggregate` count query. Accounts with fewer than 100
 * non-zero holdings resolve in a single GraphQL request.
 */
export async function fetchAccountNonZeroCoins(
  sdkV2Client: Pick<AptosSdkClient, "queryIndexer">,
  standardizedAddress: string,
  maxPages: number = NON_ZERO_COINS_MAX_PAGES,
  initialRows?: readonly FaBalance[],
): Promise<FaBalance[]> {
  const balances: FaBalance[] = initialRows ? [...initialRows] : [];
  if (
    initialRows &&
    (initialRows.length === 0 ||
      initialRows.length % NON_ZERO_COINS_PAGE_SIZE !== 0)
  ) {
    return balances;
  }

  const startPage = initialRows
    ? Math.floor(initialRows.length / NON_ZERO_COINS_PAGE_SIZE)
    : 0;

  for (let page = startPage; page < maxPages; page++) {
    const response = await sdkV2Client.queryIndexer<{
      current_fungible_asset_balances: FaBalance[];
    }>({
      query: {
        query: NON_ZERO_COINS_QUERY,
        variables: {
          owner_address: standardizedAddress,
          limit: NON_ZERO_COINS_PAGE_SIZE,
          offset: page * NON_ZERO_COINS_PAGE_SIZE,
        },
      },
    });
    const rows = response.current_fungible_asset_balances ?? [];
    balances.push(...rows);
    if (rows.length < NON_ZERO_COINS_PAGE_SIZE) {
      break;
    }
  }
  return balances;
}

export function useGetAccountNonZeroCoins(
  address: string,
  options?: {enabled?: boolean; maxPages?: number},
) {
  const queryClient = useQueryClient();
  const sdkV2Client = useSdkV2Client();
  const standardizedAddress = tryStandardizeAddress(address);
  const networkValue = useNetworkValue();
  const isEnabled = (options?.enabled ?? true) && !!standardizedAddress;
  const addressKey = standardizedAddress ?? address;

  const requestedMaxPages = Math.max(
    1,
    Math.min(
      options?.maxPages ?? NON_ZERO_COINS_MAX_PAGES,
      NON_ZERO_COINS_MAX_PAGES,
    ),
  );
  const fullQueryKey = getNonZeroCoinsQueryKey(
    addressKey,
    networkValue,
    NON_ZERO_COINS_MAX_PAGES,
  );
  const hasCachedFullData =
    requestedMaxPages < NON_ZERO_COINS_MAX_PAGES &&
    queryClient.getQueryData<FaBalance[]>(fullQueryKey) !== undefined;
  const useFullKey =
    requestedMaxPages >= NON_ZERO_COINS_MAX_PAGES || hasCachedFullData;
  const effectiveMaxPages = useFullKey
    ? NON_ZERO_COINS_MAX_PAGES
    : requestedMaxPages;
  const queryKey = getNonZeroCoinsQueryKey(
    addressKey,
    networkValue,
    effectiveMaxPages,
  );

  return useQuery<FaBalance[], ResponseError>({
    queryKey,
    queryFn: async (): Promise<FaBalance[]> => {
      if (!standardizedAddress) {
        return [];
      }

      if (useFullKey) {
        const singlePageState = queryClient.getQueryState<FaBalance[]>(
          getNonZeroCoinsQueryKey(addressKey, networkValue, 1),
        );
        const freshPageOne =
          singlePageState?.data &&
          singlePageState.data.length === NON_ZERO_COINS_PAGE_SIZE &&
          Date.now() - singlePageState.dataUpdatedAt < NON_ZERO_COINS_STALE_TIME
            ? singlePageState.data
            : undefined;
        return fetchAccountNonZeroCoins(
          sdkV2Client,
          standardizedAddress,
          NON_ZERO_COINS_MAX_PAGES,
          freshPageOne,
        );
      }

      const rows = await fetchAccountNonZeroCoins(
        sdkV2Client,
        standardizedAddress,
        effectiveMaxPages,
      );
      // Fewer rows than the capped limit means there are no further pages —
      // seed the full query key so switching to /coins is an instant cache hit.
      if (rows.length < effectiveMaxPages * NON_ZERO_COINS_PAGE_SIZE) {
        queryClient.setQueryData(fullQueryKey, rows);
      }
      return rows;
    },
    enabled: isEnabled,
    staleTime: NON_ZERO_COINS_STALE_TIME,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

/**
 * Fetch paginated fungible asset balances with bounded concurrency and a page
 * cap so spam-heavy accounts cannot trigger an unbounded GraphQL fan-out.
 */
export async function fetchAllAccountCoins(
  sdkV2Client: Pick<AptosSdkClient, "queryIndexer">,
  standardizedAddress: string,
  totalCount: number,
  maxPages: number = ALL_COINS_MAX_PAGES,
  concurrency: number = ALL_COINS_CONCURRENCY,
): Promise<FaBalance[]> {
  if (totalCount <= 0) {
    return [];
  }
  const pageCount = Math.min(
    Math.ceil(totalCount / ALL_COINS_PAGE_SIZE),
    maxPages,
  );
  const offsets = Array.from(
    {length: pageCount},
    (_, idx) => idx * ALL_COINS_PAGE_SIZE,
  );
  const allRows: FaBalance[] = [];

  for (let i = 0; i < offsets.length; i += concurrency) {
    const batch = offsets.slice(i, i + concurrency);
    const responses = await Promise.all(
      batch.map((offset) =>
        sdkV2Client.queryIndexer<{
          current_fungible_asset_balances: FaBalance[];
        }>({
          query: {
            query: COINS_QUERY,
            variables: {
              owner_address: standardizedAddress,
              limit: ALL_COINS_PAGE_SIZE,
              offset,
            },
          },
        }),
      ),
    );
    for (const response of responses) {
      allRows.push(...(response.current_fungible_asset_balances ?? []));
    }
  }

  return allRows;
}

// Legacy function that fetches all coins at once for backward compatibility
export function useGetAllAccountCoins(
  address: string,
  options?: {enabled?: boolean},
) {
  const sdkV2Client = useSdkV2Client();
  const standardizedAddress = tryStandardizeAddress(address);
  const networkValue = useNetworkValue();
  const isEnabled = options?.enabled ?? true;

  // Get count first
  const count = useGetAccountCoinCount(address, {enabled: isEnabled});

  return useQuery<FaBalance[], ResponseError>({
    queryKey: [
      "allCoinsQuery",
      standardizedAddress ?? address,
      count.data,
      networkValue,
    ],
    queryFn: async (): Promise<FaBalance[]> => {
      if (!standardizedAddress || !count.data) {
        return [];
      }
      return fetchAllAccountCoins(sdkV2Client, standardizedAddress, count.data);
    },
    enabled: isEnabled && !!standardizedAddress && count.data !== undefined,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}
