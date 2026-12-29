import {queryOptions, useQuery} from "@tanstack/react-query";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {tryStandardizeAddress} from "../../utils";
import type {IndexerQueryable} from "../indexerTransaction";
import {useGetIsGraphqlClientSupported} from "./useGraphqlClient";

/** Aptos Indexer GraphQL caps individual list queries at 100 rows. */
export const HEATMAP_PAGE_SIZE = 100;

/** Pages combined via GraphQL aliases in a single HTTP request. */
export const HEATMAP_PAGES_PER_BATCH = 5;

/** Maximum sequential batch requests per account to bound load time and rate limits. */
export const HEATMAP_MAX_BATCHES = 5;

/** Maximum recent transactions sampled for the account activity heatmap. */
export const HEATMAP_MAX_TRANSACTIONS =
  HEATMAP_PAGE_SIZE * HEATMAP_PAGES_PER_BATCH * HEATMAP_MAX_BATCHES;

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

export type AccountHeatmapTransaction = {
  version: number;
  timestampMs: number;
};

export type AccountTransactionHeatmapData = {
  transactions: AccountHeatmapTransaction[];
  /** True when the account has more transactions than the sampled cap (or a later batch errored). */
  isTruncated: boolean;
  /** True when an initial batch succeeded but a subsequent batch failed. */
  isPartialError: boolean;
  maxTransactions: number;
};

type AccountTxnHeatmapRow = {
  transaction_version: number | string;
  user_transaction?: {
    timestamp?: string | null;
  } | null;
};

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
};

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
  const maxTransactions = maxBatches * pagesPerBatch * pageSize;

  const seenVersions = new Set<number>();
  const transactions: AccountHeatmapTransaction[] = [];
  let cursor: number | undefined;
  let reachedEnd = false;
  let isPartialError = false;

  for (let batch = 0; batch < maxBatches; batch++) {
    throwIfAborted(options.signal);

    const hasCursor = cursor !== undefined;
    const query = buildHeatmapBatchQuery(pagesPerBatch, hasCursor);
    const variables: Record<string, string | number> =
      cursor !== undefined
        ? {address: addr64Hash, limit: pageSize, cursor}
        : {address: addr64Hash, limit: pageSize};

    let data: Record<string, AccountTxnHeatmapRow[] | undefined>;
    try {
      data = await client.queryIndexer<
        Record<string, AccountTxnHeatmapRow[] | undefined>
      >({
        query: {query, variables},
      });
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

        const timestampMs = parseIndexerTimestampMs(
          row.user_transaction?.timestamp,
        );
        if (timestampMs !== null) {
          transactions.push({version, timestampMs});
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
