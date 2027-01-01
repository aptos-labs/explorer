/**
 * Query options for TanStack Query.
 * These can be shared between route loaders and components.
 */

import {
  APTOS_COIN,
  type InputViewFunctionData,
  TypeTagAddress,
  TypeTagU64,
} from "@aptos-labs/ts-sdk";
import {queryOptions} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {
  emitRateLimit,
  isRateLimitLike,
} from "../context/rate-limit/rateLimitEvents";
import {objectCoreResource, tokenV2Address} from "../lib/constants";
import {mapWithConcurrencyLimit} from "../utils/mapWithConcurrencyLimit";
import type {AptosSdkClient} from "./aptosSdkClient";
import {
  networkNameFromAptosClient,
  seedPrunedWatermarkFromLedgerInfo,
} from "./archivalNode";
import {getTransaction, type ResponseError, withResponseError} from "./client";
import {toMoveResource} from "./moveResource";
import {
  MAX_CONCURRENT_TRANSACTION_FETCHES,
  runWithTransactionConcurrencyLimit,
} from "./transactionConcurrency";
import {getBlockByHeight} from "./v2";

export const ACCOUNT_RESOURCE_TYPE = "0x1::account::Account";
export const MULTISIG_ACCOUNT_RESOURCE_TYPE =
  "0x1::multisig_account::MultisigAccount";

/** Resources needed to choose title, tabs, and object redirect before the full resource list. */
export const ACCOUNT_LAYOUT_RESOURCE_TYPES = [
  ACCOUNT_RESOURCE_TYPE,
  objectCoreResource,
  tokenV2Address,
  MULTISIG_ACCOUNT_RESOURCE_TYPE,
] as const;

export const BLOCKS_QUERY_CONCURRENCY = 6;

// Transactions list query
export function transactionsQueryOptions(
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions({
    queryKey: ["transactions", "latest", networkKey],
    queryFn: async () => {
      const response = await client.getTransactions({
        options: {limit: 25},
      });
      return response;
    },
    staleTime: 10 * 1000, // 10 seconds
  });
}

// Ledger info query
export function ledgerInfoQueryOptions(
  client: AptosSdkClient,
  networkKey: string,
  staleTime: number = 1000,
) {
  return queryOptions({
    queryKey: ["ledgerInfo", networkKey],
    queryFn: async () => {
      const info = await client.getLedgerInfo();
      seedPrunedWatermarkFromLedgerInfo(
        client.config?.fullnode,
        info?.oldest_ledger_version,
        networkNameFromAptosClient(client),
      );
      return info;
    },
    staleTime,
  });
}

// Blocks list query (depends on block height)
export function blocksQueryOptions(
  client: AptosSdkClient,
  currentBlockHeight: number,
  networkKey: string,
) {
  return queryOptions({
    queryKey: ["blocks", currentBlockHeight, networkKey],
    queryFn: async () => {
      if (!currentBlockHeight) return [];

      const heights: number[] = [];
      for (let i = 0; i < 20; i++) {
        const height = currentBlockHeight - i;
        if (height >= 0) {
          heights.push(height);
        }
      }
      return mapWithConcurrencyLimit(
        heights,
        BLOCKS_QUERY_CONCURRENCY,
        (height) =>
          client.getBlockByHeight({
            blockHeight: height,
            options: {withTransactions: false},
          }),
      );
    },
    enabled: currentBlockHeight > 0,
    staleTime: 5 * 1000, // 5 seconds
  });
}

// Single transaction query
export function transactionQueryOptions(
  txnHashOrVersion: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions<Types.Transaction, ResponseError>({
    queryKey: ["transaction", {txnHashOrVersion}, networkKey],
    queryFn: ({signal}) =>
      runWithTransactionConcurrencyLimit(
        () => getTransaction(txnHashOrVersion, client),
        MAX_CONCURRENT_TRANSACTION_FETCHES,
        signal,
      ),
    // Committed transactions are immutable; pending transactions still refresh.
    staleTime: (query) =>
      query.state.data?.type === "pending_transaction"
        ? 5 * 1000
        : Number.POSITIVE_INFINITY,
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    enabled: !!txnHashOrVersion,
  });
}

// Single block query
export function blockQueryOptions(
  height: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions({
    queryKey: ["block", Number(height), true, networkKey],
    queryFn: () =>
      getBlockByHeight(
        {height: Number(height), withTransactions: true},
        client,
      ),
    staleTime: Number.POSITIVE_INFINITY, // Confirmed blocks are immutable
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}

// Account info query
export function accountInfoQueryOptions(
  address: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions({
    queryKey: ["account", {address}, networkKey],
    queryFn: async () => {
      try {
        const account = await client.getAccountInfo({
          accountAddress: address,
        });
        return account;
      } catch (error) {
        if (isRateLimitLike(error)) emitRateLimit();
        return null;
      }
    },
    staleTime: 30 * 1000, // 30 seconds
  });
}

// Single account resource query (layout probes: Account, ObjectCore, Token, Multisig)
export function accountResourceQueryOptions(
  address: string,
  resource: string,
  client: AptosSdkClient,
  networkKey: string,
  ledgerVersion?: number,
) {
  return queryOptions<Types.MoveResource, ResponseError>({
    queryKey: [
      "accountResource",
      {address, resource, ledgerVersion},
      networkKey,
    ],
    queryFn: async () => {
      const result = await withResponseError(
        client.getAccountResource({
          accountAddress: address,
          resourceType: resource as `${string}::${string}::${string}`,
          options: {
            ledgerVersion:
              ledgerVersion !== undefined ? BigInt(ledgerVersion) : undefined,
          },
        }),
      );
      // SDK returns the inner payload; restore the REST {type, data} envelope.
      return toMoveResource(resource, result);
    },
    staleTime:
      ledgerVersion !== undefined ? Number.POSITIVE_INFINITY : 5 * 60 * 1000,
    gcTime: ledgerVersion !== undefined ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: !!address,
  });
}

// Account resources query
export function accountResourcesQueryOptions(
  address: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions<Types.MoveResource[], ResponseError>({
    queryKey: ["accountResources", {address}, networkKey],
    queryFn: async () => {
      const resources = await withResponseError(
        client.getAccountResources({
          accountAddress: address,
        }),
      );
      return resources as unknown as Types.MoveResource[];
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    enabled: !!address,
  });
}

export function aptBalanceQueryOptions(
  address: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions<string, ResponseError>({
    queryKey: ["aptBalance", {address}, networkKey],
    queryFn: async () => {
      const payload: InputViewFunctionData = {
        function: "0x1::coin::balance",
        typeArguments: [APTOS_COIN],
        functionArguments: [address],
        abi: {
          parameters: [new TypeTagAddress()],
          typeParameters: [{constraints: []}],
          returnTypes: [new TypeTagU64()],
        },
      };
      return withResponseError(
        client.view<[string]>({payload}).then((res) => res[0]),
      );
    },
    retry: false,
    enabled: !!address,
  });
}

// Account modules query
export function accountModulesQueryOptions(
  address: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions({
    queryKey: ["accountModules", address, networkKey],
    queryFn: async () => {
      try {
        const modules = await client.getAccountModules({
          accountAddress: address,
        });
        return modules;
      } catch (error) {
        if (isRateLimitLike(error)) emitRateLimit();
        return [];
      }
    },
    staleTime: 60 * 1000, // 1 minute - modules change less frequently
  });
}

// Account transactions query
export function accountTransactionsQueryOptions(
  address: string,
  client: AptosSdkClient,
  networkKey: string,
) {
  return queryOptions({
    queryKey: ["accountTransactions", address, networkKey],
    queryFn: async () => {
      try {
        const transactions = await client.getAccountTransactions({
          accountAddress: address,
          options: {limit: 25},
        });
        return transactions;
      } catch (error) {
        if (isRateLimitLike(error)) emitRateLimit();
        return [];
      }
    },
    staleTime: 10 * 1000, // 10 seconds
  });
}
