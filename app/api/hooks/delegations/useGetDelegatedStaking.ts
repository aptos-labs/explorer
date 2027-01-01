import {useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {useNetworkValue, useSdkV2Client} from "../../../global-config";
import {tryStandardizeAddress} from "../../../utils";

export interface DelegatorPoolInfo {
  delegator_address: string;
  pool_address: string;
  current_pool_balance: {
    operator_commission_percentage: string;
  };
  staking_pool_metadata: {
    operator_address: string;
    operator_aptos_name?: {
      domain: string;
    };
  };
}

const DELEGATED_STAKING_QUERY = `
  query getDelegatedStaking($address: String!) {
    delegator_distinct_pool(where: {delegator_address: {_eq: $address}}) {
      delegator_address
      pool_address
      current_pool_balance {
        operator_commission_percentage
      }
      staking_pool_metadata {
        operator_address
        operator_aptos_name {
          domain
        }
      }
    }
  }
`;

export function useGetDelegatedStaking(
  delegatorAddress: Types.Address | undefined,
): {
  delegatorPools: DelegatorPoolInfo[] | undefined;
  loading: boolean;
  error: Error | undefined;
} {
  const delegatorAddress64Hash = tryStandardizeAddress(delegatorAddress);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {isLoading, error, data} = useQuery({
    queryKey: ["delegatedStaking", delegatorAddress64Hash, networkValue],
    queryFn: () =>
      client.queryIndexer<{
        delegator_distinct_pool: DelegatorPoolInfo[];
      }>({
        query: {
          query: DELEGATED_STAKING_QUERY,
          // biome-ignore lint/style/noNonNullAssertion: enabled guard ensures non-null
          variables: {address: delegatorAddress64Hash!},
        },
      }),
    enabled: !!delegatorAddress64Hash,
    staleTime: 2 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return {
    delegatorPools: data?.delegator_distinct_pool,
    loading: isLoading,
    error: error ? (error as Error) : undefined,
  };
}
