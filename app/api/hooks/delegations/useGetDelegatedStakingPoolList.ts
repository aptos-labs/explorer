import {useQuery} from "@tanstack/react-query";
import {useNetworkValue, useSdkV2Client} from "../../../global-config";
import type {AptosSdkClient} from "../../aptosSdkClient";

export interface DelegatedStakingPool {
  staking_pool_address: string;
  current_staking_pool: {
    operator_address: string;
    operator_aptos_name?: {
      domain: string;
      is_primary: boolean;
    };
  };
}

const VALIDATOR_LIST_QUERY = `
  query DelegationPools($limit: Int!, $offset: Int!) {
    delegated_staking_pools(limit: $limit, offset: $offset) {
      staking_pool_address
      current_staking_pool {
        operator_address
        operator_aptos_name {
          domain
          is_primary
        }
      }
    }
  }
`;

async function fetchAllDelegationPools(
  client: AptosSdkClient,
): Promise<DelegatedStakingPool[]> {
  const LIMIT = 100;
  let offset = 0;
  let hasMore = true;
  let allPools: DelegatedStakingPool[] = [];

  while (hasMore) {
    const result = await client.queryIndexer<{
      delegated_staking_pools: DelegatedStakingPool[];
    }>({
      query: {
        query: VALIDATOR_LIST_QUERY,
        variables: {limit: LIMIT, offset},
      },
    });

    const pools = result?.delegated_staking_pools ?? [];

    if (pools.length > 0) {
      allPools = [...allPools, ...pools];
      if (pools.length < LIMIT) {
        hasMore = false;
      } else {
        offset += LIMIT;
      }
    } else {
      hasMore = false;
    }
  }

  return allPools;
}

const SINGLE_DELEGATION_POOL_QUERY = `
  query SingleDelegationPool($address: String!) {
    delegated_staking_pools(
      where: {staking_pool_address: {_eq: $address}}
      limit: 1
    ) {
      staking_pool_address
      current_staking_pool {
        operator_address
        operator_aptos_name {
          domain
          is_primary
        }
      }
    }
  }
`;

export function useGetDelegatedStakingPool(
  stakingPoolAddress: string | undefined,
): {
  delegatedStakingPool: DelegatedStakingPool | undefined;
  loading: boolean;
  error?: Error;
} {
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {data, isLoading, error} = useQuery({
    queryKey: ["delegationPool", stakingPoolAddress, networkValue],
    queryFn: async () => {
      if (!stakingPoolAddress) return null;
      const result = await client.queryIndexer<{
        delegated_staking_pools: DelegatedStakingPool[];
      }>({
        query: {
          query: SINGLE_DELEGATION_POOL_QUERY,
          variables: {address: stakingPoolAddress},
        },
      });
      return result?.delegated_staking_pools?.[0] ?? null;
    },
    enabled: Boolean(stakingPoolAddress),
    staleTime: 5 * 60 * 1000,
  });

  return {
    delegatedStakingPool: data ?? undefined,
    loading: isLoading,
    error: error ? (error as Error) : undefined,
  };
}

export function useGetDelegatedStakingPoolList(options?: {enabled?: boolean}): {
  delegatedStakingPools: DelegatedStakingPool[];
  loading: boolean;
  error?: Error;
} {
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {data, isLoading, error} = useQuery({
    queryKey: ["delegationPools", networkValue],
    queryFn: () => fetchAllDelegationPools(client),
    enabled: options?.enabled ?? true,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  return {
    delegatedStakingPools: data || [],
    loading: isLoading,
    error: error ? (error as Error) : undefined,
  };
}
