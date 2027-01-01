import {queryOptions, useQuery} from "@tanstack/react-query";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {tryStandardizeAddress} from "../../utils";
import type {IndexerQueryable} from "../indexerTransaction";
import {useGetIsGraphqlClientSupported} from "./useGraphqlClient";

/** Aptos Indexer GraphQL caps individual list queries at 100 rows. */
export const HEATMAP_PAGE_SIZE = 100;

/** Pages combined via GraphQL aliases in a single HTTP request. */
export const HEATMAP_PAGES_PER_BATCH = 2;

/** Maximum sequential batch requests per account to bound load time and rate limits. */
export const HEATMAP_MAX_BATCHES = 5;

/** Maximum recent transactions sampled for the account activity heatmap. */
export const HEATMAP_MAX_TRANSACTIONS =
  HEATMAP_PAGE_SIZE * HEATMAP_PAGES_PER_BATCH * HEATMAP_MAX_BATCHES;

/** Per-batch timeout (ms) so slow indexer queries fail fast instead of hanging indefinitely. */
export const HEATMAP_BATCH_TIMEOUT_MS = 10_000;

/**
 * Wall-clock budget (ms) before stopping follow-up batches after batch 0 succeeds,
 * keeping Analytics responsive even when the indexer is congested.
 */
export const HEATMAP_TOTAL_BUDGET_MS = 8_000;

/** How long a fetched account heatmap stays fresh before eligible for refresh (10 min). */
export const HEATMAP_STALE_TIME = 10 * 60 * 1000;

/** How long an unused account heatmap stays in React Query memory cache (1 hour). */
export const HEATMAP_GC_TIME = 60 * 60 * 1000;

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  if (signal.reason !== undefined) {
    throw signal.reason;
  }
  throw new DOMException("The operation was aborted.", "AbortError");
}

export type CounterpartyDirection = "in" | "out" | "interaction";

export type CounterpartyInteraction = {
  address: string;
  direction: CounterpartyDirection;
};

export type AccountHeatmapTransaction = {
  version: number;
  timestampMs: number;
  /** Standardized sender address of the user transaction, when available. */
  sender?: string;
  /** Full entry function identifier (`0x...::module::function`), if any. */
  entryFunctionId?: string;
  /** Standardized contract address of the entry function, if any. */
  contractAddress?: string;
  /** Module name of the entry function, if any. */
  moduleName?: string;
  /** Entry function name, if any. */
  functionName?: string;
  /** Actual gas fee in octas paid by this account on this transaction. */
  gasFeeOctas?: number;
  /** Total gas fee in octas recorded on this transaction (including sponsored/other-sender gas). */
  txGasFeeOctas?: number;
  /** Distinct counterparty addresses derived from transfer activities and sender/contract interactions. */
  counterparties?: CounterpartyInteraction[];
};

export type AccountTransactionHeatmapData = {
  transactions: AccountHeatmapTransaction[];
  /** True when the account has more transactions than the sampled cap (or a later batch errored). */
  isTruncated: boolean;
  /** True when an initial batch succeeded but a subsequent batch failed. */
  isPartialError: boolean;
  maxTransactions: number;
};

type FungibleAssetActivityRow = {
  owner_address?: string | null;
  is_gas_fee?: boolean | null;
  amount?: number | string | null;
  type?: string | null;
  gas_fee_payer_address?: string | null;
};

type AccountTxnHeatmapRow = {
  transaction_version: number | string;
  user_transaction?: {
    timestamp?: string | null;
    sender?: string | null;
    entry_function_id_str?: string | null;
    entry_function_contract_address?: string | null;
    entry_function_module_name?: string | null;
    entry_function_function_name?: string | null;
  } | null;
  fungible_asset_activities?: FungibleAssetActivityRow[] | null;
};

const FRAMEWORK_ADDRESS =
  "0x0000000000000000000000000000000000000000000000000000000000000001";

function parseEntryFunctionParts(entryFunctionId: string | undefined): {
  contractAddress?: string;
  moduleName?: string;
  functionName?: string;
} {
  if (!entryFunctionId) return {};
  const parts = entryFunctionId.split("::");
  if (parts.length < 3) return {};
  return {
    contractAddress: tryStandardizeAddress(parts[0]),
    moduleName: parts[1] || undefined,
    functionName: parts.slice(2).join("::") || undefined,
  };
}

function isWithdrawActivityType(type: string | null | undefined): boolean {
  if (!type) return false;
  return /Withdraw(?:Event)?$/i.test(type);
}

function isDepositActivityType(type: string | null | undefined): boolean {
  if (!type) return false;
  return /Deposit(?:Event)?$/i.test(type);
}

function extractGasAndCounterparties(
  selfAddr64: string,
  sender: string | undefined,
  contractAddress: string | undefined,
  activities: readonly FungibleAssetActivityRow[] | null | undefined,
): {
  gasFeeOctas: number;
  txGasFeeOctas: number;
  counterparties: CounterpartyInteraction[];
} {
  let gasFeeOctas = 0;
  let txGasFeeOctas = 0;
  let selfWithdrew = false;
  let selfDeposited = false;
  const nonGasActivities: Array<{
    owner: string;
    isWithdraw: boolean;
    isDeposit: boolean;
  }> = [];

  if (Array.isArray(activities)) {
    for (const act of activities) {
      if (act.is_gas_fee) {
        const rawAmount = Number(act.amount);
        if (Number.isFinite(rawAmount) && rawAmount > 0) {
          txGasFeeOctas += rawAmount;
          const payer =
            tryStandardizeAddress(act.gas_fee_payer_address ?? "") ??
            tryStandardizeAddress(act.owner_address ?? "") ??
            sender;
          if (payer === selfAddr64) {
            gasFeeOctas += rawAmount;
          }
        }
        continue;
      }

      const owner = tryStandardizeAddress(act.owner_address ?? "");
      if (!owner) continue;
      const isWithdraw = isWithdrawActivityType(act.type);
      const isDeposit = isDepositActivityType(act.type);
      if (owner === selfAddr64) {
        if (isWithdraw) selfWithdrew = true;
        if (isDeposit) selfDeposited = true;
      } else {
        nonGasActivities.push({owner, isWithdraw, isDeposit});
      }
    }
  }

  const directionByAddr = new Map<string, CounterpartyDirection>();
  const record = (addr: string, direction: CounterpartyDirection) => {
    if (!addr || addr === selfAddr64) return;
    const existing = directionByAddr.get(addr);
    // Prefer directional transfer ("in"/"out") over generic "interaction"
    if (
      !existing ||
      (existing === "interaction" && direction !== "interaction")
    ) {
      directionByAddr.set(addr, direction);
    }
  };

  for (const act of nonGasActivities) {
    if (act.isDeposit && (selfWithdrew || sender === selfAddr64)) {
      record(act.owner, "out");
    } else if (act.isWithdraw && (selfDeposited || sender !== selfAddr64)) {
      record(act.owner, "in");
    } else {
      record(act.owner, "interaction");
    }
  }

  if (sender && sender !== selfAddr64 && !directionByAddr.has(sender)) {
    record(sender, "in");
  }

  if (
    sender === selfAddr64 &&
    contractAddress &&
    contractAddress !== selfAddr64 &&
    contractAddress !== FRAMEWORK_ADDRESS &&
    directionByAddr.size === 0
  ) {
    record(contractAddress, "interaction");
  }

  const counterparties: CounterpartyInteraction[] = [];
  for (const [address, direction] of directionByAddr.entries()) {
    counterparties.push({address, direction});
  }

  return {gasFeeOctas, txGasFeeOctas, counterparties};
}

/**
 * Parse an Aptos Indexer timestamp string into UTC epoch milliseconds.
 * Indexer `timestamp` scalars are ISO-8601 UTC strings without a trailing `Z`
 * (e.g. `"2026-12-29T13:55:14.350788"`).
 */
export function parseIndexerTimestampMs(
  timestamp: string | null | undefined,
): number | null {
  if (!timestamp) return null;
  const trimmed = timestamp.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const raw = Number(trimmed);
    if (!Number.isFinite(raw) || raw <= 0) return null;
    // Microseconds (16+ digits) vs milliseconds (13 digits) vs seconds (10 digits)
    if (trimmed.length >= 16) return Math.floor(raw / 1000);
    if (trimmed.length >= 13) return raw;
    return raw * 1000;
  }

  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalized = hasZone ? trimmed : `${trimmed}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Build a batched GraphQL query fetching `pageCount` consecutive pages of
 * `account_transactions` in a single request using aliases (`p0`, `p1`, ...).
 * Uses keyset cursor (`transaction_version < $cursor`) on subsequent batches to
 * stay on the `(account_address, transaction_version)` index without deep offsets.
 */
export function buildHeatmapBatchQuery(
  pageCount: number,
  hasCursor: boolean,
): string {
  const varDecls = hasCursor
    ? "$address: String!, $limit: Int!, $cursor: bigint!"
    : "$address: String!, $limit: Int!";
  const whereClause = hasCursor
    ? "{account_address: {_eq: $address}, transaction_version: {_lt: $cursor}}"
    : "{account_address: {_eq: $address}}";

  const pages: string[] = [];
  for (let i = 0; i < pageCount; i++) {
    const offset = i * HEATMAP_PAGE_SIZE;
    pages.push(`  p${i}: account_transactions(
    where: ${whereClause}
    order_by: {transaction_version: desc}
    limit: $limit
    offset: ${offset}
  ) {
    transaction_version
    user_transaction {
      timestamp
      sender
      entry_function_id_str
      entry_function_contract_address
      entry_function_module_name
      entry_function_function_name
    }
    fungible_asset_activities(limit: 6) {
      owner_address
      is_gas_fee
      amount
      type
      gas_fee_payer_address
    }
  }`);
  }

  return `query AccountTransactionHeatmapBatch(${varDecls}) {\n${pages.join("\n")}\n}`;
}

export type FetchAccountTransactionHeatmapOptions = {
  signal?: AbortSignal;
  maxBatches?: number;
  pagesPerBatch?: number;
  pageSize?: number;
  batchTimeoutMs?: number;
  totalBudgetMs?: number;
};

async function withBatchTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (timeoutMs <= 0) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timerId);
      reject(
        signal?.reason ??
          new DOMException("The operation was aborted.", "AbortError"),
      );
    };
    const timerId = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      reject(
        new DOMException(
          `Analytics batch request timed out after ${timeoutMs}ms`,
          "TimeoutError",
        ),
      );
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, {once: true});
    promise.then(
      (value) => {
        clearTimeout(timerId);
        signal?.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        clearTimeout(timerId);
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Fetch up to `maxBatches * pagesPerBatch * pageSize` recent transactions with
 * timestamps for an account via bounded batched GraphQL queries.
 */
export async function fetchAccountTransactionHeatmap(
  client: IndexerQueryable,
  addr64Hash: string,
  options: FetchAccountTransactionHeatmapOptions = {},
): Promise<AccountTransactionHeatmapData> {
  const maxBatches = options.maxBatches ?? HEATMAP_MAX_BATCHES;
  const pagesPerBatch = options.pagesPerBatch ?? HEATMAP_PAGES_PER_BATCH;
  const pageSize = options.pageSize ?? HEATMAP_PAGE_SIZE;
  const batchTimeoutMs = options.batchTimeoutMs ?? HEATMAP_BATCH_TIMEOUT_MS;
  const totalBudgetMs = options.totalBudgetMs ?? HEATMAP_TOTAL_BUDGET_MS;
  const maxTransactions = maxBatches * pagesPerBatch * pageSize;

  const startedAt = Date.now();
  const seenVersions = new Set<number>();
  const transactions: AccountHeatmapTransaction[] = [];
  let cursor: number | undefined;
  let reachedEnd = false;
  let isPartialError = false;

  for (let batch = 0; batch < maxBatches; batch++) {
    throwIfAborted(options.signal);

    if (
      batch > 0 &&
      totalBudgetMs > 0 &&
      Date.now() - startedAt >= totalBudgetMs
    ) {
      break;
    }

    const hasCursor = cursor !== undefined;
    const query = buildHeatmapBatchQuery(pagesPerBatch, hasCursor);
    const variables: Record<string, string | number> =
      cursor !== undefined
        ? {address: addr64Hash, limit: pageSize, cursor}
        : {address: addr64Hash, limit: pageSize};

    let data: Record<string, AccountTxnHeatmapRow[] | undefined>;
    try {
      data = await withBatchTimeout(
        client.queryIndexer<Record<string, AccountTxnHeatmapRow[] | undefined>>(
          {
            query: {query, variables},
          },
        ),
        batchTimeoutMs,
        options.signal,
      );
    } catch (error) {
      throwIfAborted(options.signal);
      if (batch === 0) {
        throw error;
      }
      isPartialError = true;
      break;
    }

    throwIfAborted(options.signal);

    let batchLowestVersion: number | undefined;
    for (let page = 0; page < pagesPerBatch; page++) {
      const rows = data?.[`p${page}`];
      if (!Array.isArray(rows)) {
        reachedEnd = true;
        break;
      }

      for (const row of rows) {
        const version = Number(row.transaction_version);
        if (!Number.isFinite(version)) continue;

        if (batchLowestVersion === undefined || version < batchLowestVersion) {
          batchLowestVersion = version;
        }

        if (seenVersions.has(version)) continue;
        seenVersions.add(version);

        const ut = row.user_transaction;
        const timestampMs = parseIndexerTimestampMs(ut?.timestamp);
        if (timestampMs !== null) {
          const sender = tryStandardizeAddress(ut?.sender ?? "");
          const entryFunctionId =
            ut?.entry_function_id_str?.trim() || undefined;
          const parsedFn = parseEntryFunctionParts(entryFunctionId);
          const contractAddress =
            tryStandardizeAddress(ut?.entry_function_contract_address ?? "") ??
            parsedFn.contractAddress;
          const moduleName =
            ut?.entry_function_module_name?.trim() || parsedFn.moduleName;
          const functionName =
            ut?.entry_function_function_name?.trim() || parsedFn.functionName;
          const {gasFeeOctas, txGasFeeOctas, counterparties} =
            extractGasAndCounterparties(
              addr64Hash,
              sender,
              contractAddress,
              row.fungible_asset_activities,
            );

          transactions.push({
            version,
            timestampMs,
            ...(sender ? {sender} : {}),
            ...(entryFunctionId ? {entryFunctionId} : {}),
            ...(contractAddress ? {contractAddress} : {}),
            ...(moduleName ? {moduleName} : {}),
            ...(functionName ? {functionName} : {}),
            ...(gasFeeOctas > 0 ? {gasFeeOctas} : {}),
            ...(txGasFeeOctas > 0 ? {txGasFeeOctas} : {}),
            ...(counterparties.length > 0 ? {counterparties} : {}),
          });
        }
      }

      if (rows.length < pageSize) {
        reachedEnd = true;
        break;
      }
    }

    if (reachedEnd || batchLowestVersion === undefined) {
      reachedEnd = true;
      break;
    }

    cursor = batchLowestVersion;
  }

  return {
    transactions,
    isTruncated: !reachedEnd || isPartialError,
    isPartialError,
    maxTransactions,
  };
}

export function accountTransactionHeatmapQueryOptions(
  addr64Hash: string | undefined,
  client: IndexerQueryable,
  networkValue: string,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: ["accountTransactionHeatmap", addr64Hash, networkValue],
    queryFn: ({signal}) =>
      fetchAccountTransactionHeatmap(client, addr64Hash ?? "", {signal}),
    enabled: Boolean(addr64Hash) && enabled,
    staleTime: HEATMAP_STALE_TIME,
    gcTime: HEATMAP_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}

export function useGetAccountTransactionHeatmap(
  address: string,
  options: {enabled?: boolean} = {},
) {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();
  const enabled = (options.enabled ?? true) && isGraphqlSupported;

  return useQuery(
    accountTransactionHeatmapQueryOptions(
      addr64Hash,
      client,
      networkValue,
      enabled,
    ),
  );
}
