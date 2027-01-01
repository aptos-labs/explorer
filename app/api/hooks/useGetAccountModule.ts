import {type UseQueryResult, useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {useAptosClient, useNetworkValue} from "../../global-config";
import {getAccountModule} from "..";
import type {ResponseError} from "../client";

export function useGetAccountModule(
  address: string,
  moduleName: string,
  ledgerVersion?: number,
  options?: {enabled?: boolean},
): UseQueryResult<Types.MoveModuleBytecode, ResponseError> {
  const networkValue = useNetworkValue();
  const aptosClient = useAptosClient();

  const isImmutable = ledgerVersion !== undefined;

  return useQuery<Types.MoveModuleBytecode, ResponseError>({
    queryKey: [
      "accountModule",
      {address, moduleName, ledgerVersion},
      networkValue,
    ],
    queryFn: () =>
      getAccountModule({address, moduleName, ledgerVersion}, aptosClient),
    staleTime: isImmutable ? Number.POSITIVE_INFINITY : 5 * 60 * 1000,
    gcTime: isImmutable ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: options?.enabled,
  });
}
