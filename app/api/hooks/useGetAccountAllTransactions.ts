import {queryOptions, useQuery} from "@tanstack/react-query";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {tryStandardizeAddress} from "../../utils";
import type {AptosSdkClient} from "../aptosSdkClient";
import type {FunctionFilterParams} from "./useFunctionFilter";

/** Page size for the account transactions tab (GraphQL and REST). */
export const ACCOUNT_TXN_PAGE_SIZE = 25;

const ACCOUNT_TRANSACTIONS_COUNT_QUERY = `
  query AccountTransactionsCount($address: String) {
    account_transactions_aggregate(where: {account_address: {_eq: $address}}) {
      aggregate {
        count
      }
    }
  }
`;

export function accountTxnCountQueryOptions(
  addr64Hash: string | undefined,
  client: AptosSdkClient,
  networkValue: string,
) {
  return queryOptions({
    queryKey: ["accountTxnCount", addr64Hash, networkValue],
    queryFn: () =>
      client.queryIndexer<{
        account_transactions_aggregate: {aggregate: {count: number}};
      }>({
        query: {
          query: ACCOUNT_TRANSACTIONS_COUNT_QUERY,
          variables: {address: addr64Hash},
        },
      }),
    enabled: !!addr64Hash,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

export function useGetAccountAllTransactionCount(address: string): {
  count: number | undefined;
  isLoading: boolean;
  isError: boolean;
} {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {data, isLoading, isError} = useQuery(
    accountTxnCountQueryOptions(addr64Hash, client, networkValue),
  );

  return {
    count:
      typeof data?.account_transactions_aggregate?.aggregate?.count === "number"
        ? data.account_transactions_aggregate.aggregate.count
        : undefined,
    isLoading,
    isError,
  };
}

const ACCOUNT_TRANSACTIONS_QUERY = `
  query AccountTransactionsData($address: String, $limit: Int, $offset: Int) {
    account_transactions(
      where: {account_address: {_eq: $address}}
      order_by: {transaction_version: desc}
      limit: $limit
      offset: $offset
    ) {
      transaction_version
    }
  }
`;

export function accountTxnVersionsQueryOptions(
  addr64Hash: string | undefined,
  client: AptosSdkClient,
  networkValue: string,
  limit: number,
  offset?: number,
) {
  return queryOptions({
    queryKey: ["accountTxnVersions", addr64Hash, limit, offset, networkValue],
    queryFn: () =>
      client.queryIndexer<{
        account_transactions: {transaction_version: number}[];
      }>({
        query: {
          query: ACCOUNT_TRANSACTIONS_QUERY,
          variables: {address: addr64Hash, limit, offset},
        },
      }),
    enabled: !!addr64Hash,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

export function useGetAccountAllTransactionVersions(
  address: string,
  limit: number,
  offset?: number,
): {
  versions: number[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
} {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {data, isLoading, isError, error, refetch} = useQuery(
    accountTxnVersionsQueryOptions(
      addr64Hash,
      client,
      networkValue,
      limit,
      offset,
    ),
  );

  if (!data) return {versions: [], isLoading, isError, error, refetch};
  const rows = data.account_transactions;
  if (!Array.isArray(rows)) {
    return {versions: [], isLoading, isError, error, refetch};
  }
  return {
    versions: rows.map(
      (resource: {transaction_version: number}) => resource.transaction_version,
    ),
    isLoading,
    isError,
    error,
    refetch,
  };
}

export function useGetAllAccountTransactionVersions(address: string): {
  versions: number[];
  loading: boolean;
  error: unknown;
} {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();

  const {isLoading, error, data} = useQuery({
    queryKey: ["allAccountTxnVersions", addr64Hash, networkValue],
    queryFn: () =>
      client.queryIndexer<{
        account_transactions: {transaction_version: number}[];
      }>({
        query: {
          query: ACCOUNT_TRANSACTIONS_QUERY,
          variables: {address: addr64Hash, limit: 10000, offset: 0},
        },
      }),
    enabled: !!addr64Hash,
  });

  if (!addr64Hash || error) {
    return {versions: [], loading: isLoading, error};
  }

  if (isLoading || !data) {
    return {versions: [], loading: true, error: null};
  }

  const rows = data.account_transactions;
  const versions = Array.isArray(rows)
    ? rows.map((r: {transaction_version: number}) => r.transaction_version)
    : [];

  return {
    versions,
    loading: false,
    error: null,
  };
}

function buildAccountFunctionWhereClause(filter: FunctionFilterParams): string {
  const conditions: string[] = ["sender: {_eq: $sender}"];
  if (filter.address) {
    conditions.push(
      `entry_function_contract_address: {_eq: $entry_function_contract_address}`,
    );
  }
  if (filter.module) {
    conditions.push(
      `entry_function_module_name: {_eq: $entry_function_module_name}`,
    );
  }
  if (filter.functionName) {
    conditions.push(
      `entry_function_function_name: {_eq: $entry_function_function_name}`,
    );
  }
  return conditions.join("\n        ");
}

function buildAccountFunctionVarDecls(filter: FunctionFilterParams): string {
  const decls: string[] = ["$sender: String"];
  if (filter.address) {
    decls.push("$entry_function_contract_address: String");
  }
  if (filter.module) {
    decls.push("$entry_function_module_name: String");
  }
  if (filter.functionName) {
    decls.push("$entry_function_function_name: String");
  }
  return decls.join(", ");
}

function buildAccountFunctionVariables(
  sender: string,
  filter: FunctionFilterParams,
): Record<string, string> {
  const vars: Record<string, string> = {sender};
  if (filter.address) {
    vars.entry_function_contract_address =
      tryStandardizeAddress(filter.address) ?? filter.address;
  }
  if (filter.module) {
    vars.entry_function_module_name = filter.module;
  }
  if (filter.functionName) {
    vars.entry_function_function_name = filter.functionName;
  }
  return vars;
}

function buildAccountUserTransactionsByFunctionQuery(
  filter: FunctionFilterParams,
): string {
  return `
  query AccountUserTransactionsByFunction(${buildAccountFunctionVarDecls(filter)}, $limit: Int, $offset: Int) {
    user_transactions(
      where: {
        ${buildAccountFunctionWhereClause(filter)}
      }
      order_by: {version: desc}
      limit: $limit
      offset: $offset
    ) {
      version
    }
  }
`;
}

function buildAccountUserTransactionsByFunctionCountQuery(
  filter: FunctionFilterParams,
): string {
  return `
  query AccountUserTransactionsByFunctionCount(${buildAccountFunctionVarDecls(filter)}) {
    user_transactions_aggregate(
      where: {
        ${buildAccountFunctionWhereClause(filter)}
      }
    ) {
      aggregate {
        count
      }
    }
  }
`;
}

export function useGetAccountTransactionsByFunctionCount(
  address: string,
  functionFilter: FunctionFilterParams,
): number | undefined {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const filterActive =
    functionFilter.address !== "" ||
    functionFilter.module !== "" ||
    functionFilter.functionName !== "";

  const {data} = useQuery({
    queryKey: ["accountTxnByFnCount", addr64Hash, functionFilter, networkValue],
    queryFn: () =>
      client.queryIndexer<{
        user_transactions_aggregate: {aggregate: {count: number}};
      }>({
        query: {
          query:
            buildAccountUserTransactionsByFunctionCountQuery(functionFilter),
          variables: buildAccountFunctionVariables(
            addr64Hash ?? "",
            functionFilter,
          ),
        },
      }),
    enabled: !!addr64Hash && filterActive,
  });

  return typeof data?.user_transactions_aggregate?.aggregate?.count === "number"
    ? data.user_transactions_aggregate.aggregate.count
    : undefined;
}

export function useGetAccountTransactionVersionsByFunction(
  address: string,
  functionFilter: FunctionFilterParams,
  limit: number,
  offset?: number,
): {versions: number[]; isLoading: boolean; isError: boolean} {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const filterActive =
    functionFilter.address !== "" ||
    functionFilter.module !== "" ||
    functionFilter.functionName !== "";

  const {data, isLoading, isError} = useQuery({
    queryKey: [
      "accountTxnVersionsByFn",
      addr64Hash,
      functionFilter,
      limit,
      offset,
      networkValue,
    ],
    queryFn: () =>
      client.queryIndexer<{
        user_transactions: {version: number}[];
      }>({
        query: {
          query: buildAccountUserTransactionsByFunctionQuery(functionFilter),
          variables: {
            ...buildAccountFunctionVariables(addr64Hash ?? "", functionFilter),
            limit,
            offset,
          },
        },
      }),
    enabled: !!addr64Hash && filterActive,
  });

  if (!data) return {versions: [], isLoading, isError};

  const rows = data.user_transactions;
  const versions = Array.isArray(rows)
    ? rows.map((txn: {version: number}) => txn.version)
    : [];

  return {
    versions,
    isLoading,
    isError,
  };
}
