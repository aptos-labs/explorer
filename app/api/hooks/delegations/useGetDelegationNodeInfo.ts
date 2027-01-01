import {useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {useAptosClient, useNetworkValue} from "../../../global-config";
import {getValidatorCommission, getValidatorState} from "../..";
import type {ResponseError} from "../../client";
import {combineQueries} from "../../query-utils";
import {useGetNumberOfDelegators} from "./useGetNumberOfDelegators";

// CombinedGraphQLErrors replaced with Error after Apollo removal

type DelegationNodeInfoProps = {
  validatorAddress: Types.Address;
};

type DelegationNodeInfoResponse = {
  commission: number | undefined;
  commissionNextCycle?: number | undefined;
  isQueryLoading: boolean;
  validatorStatus: Types.MoveValue[] | undefined;
  numberOfDelegators?: number;
  error: ResponseError | Error | null;
};

export function useGetDelegationNodeInfo({
  validatorAddress,
}: DelegationNodeInfoProps): DelegationNodeInfoResponse {
  const client = useAptosClient();
  const networkValue = useNetworkValue();

  // Validate validatorAddress
  const isValidAddress = !!validatorAddress && validatorAddress.length > 0;

  // Get number of delegators
  const {
    numberOfDelegators,
    loading: delegatorsLoading,
    error: delegatorsError,
  } = useGetNumberOfDelegators(isValidAddress ? validatorAddress : "");

  const {
    combinedQueryState,
    queries: [validatorCommissionQuery, validatorStateQuery],
  } = combineQueries([
    useQuery<Types.MoveValue[], ResponseError, number>({
      queryKey: ["validatorCommission", networkValue, validatorAddress],
      queryFn: () => getValidatorCommission(client, validatorAddress),
      select: (res) => Number(res ? res[0] : 0) / 100, // commission rate: 22.85% is represented as 2285
      enabled: !!client && isValidAddress,
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: false,
    }),
    useQuery<Types.MoveValue[], ResponseError>({
      queryKey: ["validatorState", networkValue, validatorAddress],
      queryFn: () => getValidatorState(client, validatorAddress),
      enabled: !!client && isValidAddress,
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: false,
    }),
  ]);

  return {
    isQueryLoading: combinedQueryState.isLoading || delegatorsLoading,
    error: combinedQueryState.error || delegatorsError || null,
    commission: validatorCommissionQuery.data,
    validatorStatus: validatorStateQuery.data,
    numberOfDelegators,
  };
}
