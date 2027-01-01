import {useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {useNetworkValue, useSdkV2Client} from "../../../global-config";
import {tryStandardizeAddress} from "../../../utils";

export interface DelegatedStakingActivity {
  amount: bigint;
  delegator_address: Types.Address;
  event_index: number;
  event_type: string;
  pool_address: Types.Address;
  transaction_version: bigint;
}

type RawDelegatedStakingActivity = Omit<
  DelegatedStakingActivity,
  "amount" | "transaction_version"
> & {
  amount: number | string | bigint;
  transaction_version: number | string | bigint;
};

const DELEGATED_STAKING_ACTIVITY_QUERY = `
  query getDelegatedStakingActivities($address: String!, $pool: String) {
    delegated_staking_activities(
      where: {delegator_address: {_eq: $address}, pool_address: {_eq: $pool}}
      order_by: [{transaction_version: asc}, {event_index: asc}]
    ) {
      amount
      delegator_address
      event_index
      event_type
      pool_address
      transaction_version
    }
  }
`;

export function useGetDelegatedStakeOperationActivities(
  delegatorAddress: Types.Address,
  poolAddress: Types.Address,
): {
  activities: DelegatedStakingActivity[] | undefined;
  loading: boolean;
  error: Error | undefined;
} {
  const delegatorAddress64Hash = tryStandardizeAddress(delegatorAddress);
  const poolAddress64Hash = tryStandardizeAddress(poolAddress);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {isLoading, error, data} = useQuery({
    queryKey: [
      "delegatedStakeActivities",
      delegatorAddress64Hash,
      poolAddress64Hash,
      networkValue,
    ],
    queryFn: async () => {
      const response = await client.queryIndexer<{
        delegated_staking_activities: RawDelegatedStakingActivity[];
      }>({
        query: {
          query: DELEGATED_STAKING_ACTIVITY_QUERY,
          variables: {
            address: delegatorAddress64Hash,
            pool: poolAddress64Hash,
          },
        },
      });

      return {
        delegated_staking_activities: response.delegated_staking_activities.map(
          (activity) => ({
            ...activity,
            amount: BigInt(activity.amount),
            transaction_version: BigInt(activity.transaction_version),
          }),
        ),
      };
    },
    enabled: !!delegatorAddress64Hash && !!poolAddress64Hash,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return {
    activities: data?.delegated_staking_activities,
    loading: isLoading,
    error: error ? (error as Error) : undefined,
  };
}
