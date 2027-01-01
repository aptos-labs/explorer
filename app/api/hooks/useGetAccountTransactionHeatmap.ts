import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQueries,
} from "@tanstack/react-query";
import {useMemo} from "react";
import {
  emitRateLimit,
  isRateLimitLike,
} from "../../context/rate-limit/rateLimitEvents";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {aptosGatewayApiKeyHeaders} from "../../lib/aptosGatewayAuth";
import {tryStandardizeAddress} from "../../utils";
import type {IndexerQueryable} from "../indexerTransaction";
import {useGetIsGraphqlClientSupported} from "./useGraphqlClient";

/** Aptos Indexer GraphQL caps individual list queries at 100 rows. */
export const HEATMAP_PAGE_SIZE = 100;

/** Maximum sequential pages a user can load via progressive "Load older history". */
export const HEATMAP_MAX_PAGES = 10;

/** Maximum recent transactions sampled across progressive pages. */
export const HEATMAP_MAX_TRANSACTIONS = HEATMAP_PAGE_SIZE * HEATMAP_MAX_PAGES;

/** Per-request timeout (ms) so slow indexer queries fail fast instead of hanging. */
export const HEATMAP_BATCH_TIMEOUT_MS = 10_000;

/** How long fetched account analytics data stays fresh before eligible for refresh (10 min). */
export const HEATMAP_STALE_TIME = 10 * 60 * 1000;

/** How long unused account analytics data stays in React Query memory cache (1 hour). */
export const HEATMAP_GC_TIME = 60 * 60 * 1000;

/** Versions per gas-fee enrichment query (1 gas row per txn -> <=100 rows). */
export const ANALYTICS_GAS_CHUNK_SIZE = 100;

/**
 * Versions per aliased `fungible_asset_activities` sub-chunk when enriching
 * counterparty transfers. Keeps each alias well below Hasura's 100-row cap
 * while resolving up to 100 versions in a single GraphQL HTTP request.
 */
export const ANALYTICS_TRANSFER_SUBCHUNK_SIZE = 10;

/** Per-alias row cap for non-gas transfer activity enrichment. */
export const ANALYTICS_TRANSFER_SUBCHUNK_LIMIT = 60;

export type AbortableIndexerClient = IndexerQueryable & {
  config?: {
    indexer?: string;
    clientConfig?: {
      API_KEY?: string;
      HEADERS?: Record<string, string | number | boolean>;
    };
  };
};

type FetchLike = typeof fetch;

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  if (signal.reason !== undefined) {
    throw signal.reason;
  }
  throw new DOMException("The operation was aborted.", "AbortError");
}

/**
 * Only refetch on remount when the previous fetch failed. Fresh (or even stale
 * cached) successful responses stay cached across tab switches to avoid
 * redundant upstream GraphQL requests, while transient errors recover cleanly.
 */
export function shouldRefetchAnalyticsOnMount(query: {
  state: {status: string};
}): boolean {
  return query.state.status === "error";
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
  /** Actual gas fee in octas paid by this account on this transaction (lazily enriched). */
  gasFeeOctas?: number;
  /** Total gas fee in octas recorded on this transaction (lazily enriched). */
  txGasFeeOctas?: number;
  /** Distinct counterparty addresses derived from sender/contract and lazily enriched transfers. */
  counterparties?: CounterpartyInteraction[];
};

export type AccountAnalyticsCorePage = {
  transactions: AccountHeatmapTransaction[];
  /** Number of raw `account_transactions` rows returned (including non-user txns). */
  rawRowCount: number;
  lowestVersion: number | undefined;
  reachedEnd: boolean;
};

export type AccountTransactionHeatmapData = {
  transactions: AccountHeatmapTransaction[];
  /** Total raw `account_transactions` rows inspected (helps distinguish system-only accounts). */
  sampledRawRows: number;
  /** Number of progressive pages loaded so far. */
  pagesLoaded: number;
  /** True when more older pages can be loaded via `fetchNextPage`. */
  hasMore: boolean;
  /** True when the account has more transactions than currently loaded (or a follow-up page errored). */
  isTruncated: boolean;
  /** True when initial page succeeded but a follow-up page load failed. */
  isPartialError: boolean;
  maxTransactions: number;
  /** Immutable per-page version chunks so lazy sub-tab caches never invalidate on "Load older history". */
  pageVersionChunks?: number[][];
};

export type AccountAnalyticsGasEntry = {
  gasFeeOctas: number;
  txGasFeeOctas: number;
};

export type AccountAnalyticsGasMap = Record<number, AccountAnalyticsGasEntry>;

export type AccountAnalyticsTransferRow = {
  transaction_version?: number | string;
  owner_address?: string | null;
  type?: string | null;
};

export type AccountAnalyticsTransferMap = Record<
  number,
  AccountAnalyticsTransferRow[]
>;

type AccountTxnCoreRow = {
  transaction_version: number | string;
  user_transaction?: {
    timestamp?: string | null;
    sender?: string | null;
    entry_function_id_str?: string | null;
    entry_function_contract_address?: string | null;
    entry_function_module_name?: string | null;
    entry_function_function_name?: string | null;
  } | null;
};

type GasActivityRow = {
  transaction_version: number | string;
  owner_address?: string | null;
  amount?: number | string | null;
  gas_fee_payer_address?: string | null;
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

/**
 * Derive immediate baseline counterparties from core transaction metadata alone
 * (`sender` and `contractAddress`) with zero extra GraphQL calls.
 */
export function extractCounterpartiesFromActivities(
  selfAddr64: string,
  sender: string | undefined,
  contractAddress: string | undefined,
  activities?: readonly AccountAnalyticsTransferRow[] | null,
): CounterpartyInteraction[] {
  let selfWithdrew = false;
  let selfDeposited = false;
  const nonGasActivities: Array<{
    owner: string;
    isWithdraw: boolean;
    isDeposit: boolean;
  }> = [];

  if (Array.isArray(activities)) {
    for (const act of activities) {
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
  return counterparties;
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
 * Lightweight core GraphQL query fetching one page of `account_transactions`
 * joined ONLY with `user_transaction` (no `fungible_asset_activities` lateral
 * join and no `offset`). Uses keyset pagination (`transaction_version < $cursor`)
 * for subsequent progressive pages.
 */
export function buildAnalyticsCorePageQuery(hasCursor: boolean): string {
  const varDecls = hasCursor
    ? "$address: String!, $limit: Int!, $cursor: bigint!"
    : "$address: String!, $limit: Int!";
  const whereClause = hasCursor
    ? "{account_address: {_eq: $address}, transaction_version: {_lt: $cursor}}"
    : "{account_address: {_eq: $address}}";

  return `query AccountAnalyticsCorePage(${varDecls}) {
  account_transactions(
    where: ${whereClause}
    order_by: {transaction_version: desc}
    limit: $limit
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
  }
}`;
}

/**
 * Lazy gas-fee enrichment query for `Gas & Activity`. Because each transaction
 * has at most one `is_gas_fee = true` row, up to 100 versions resolve in one
 * fast `_in` query without hitting Hasura's 100-row list limit.
 */
export function buildAnalyticsGasFeesQuery(): string {
  return `query AccountAnalyticsGasFees($versions: [bigint!]!, $limit: Int!) {
  fungible_asset_activities(
    where: {transaction_version: {_in: $versions}, is_gas_fee: {_eq: true}}
    limit: $limit
  ) {
    transaction_version
    owner_address
    amount
    gas_fee_payer_address
  }
}`;
}

/**
 * Lazy transfer-activity enrichment query for `Top Counterparties`. Batches
 * `subChunkCount` slices of up to `ANALYTICS_TRANSFER_SUBCHUNK_SIZE` versions
 * via GraphQL aliases so an entire 100-version page resolves in one HTTP call.
 */
export function buildAnalyticsTransfersQuery(subChunkCount: number): string {
  const decls: string[] = [];
  const aliases: string[] = [];
  for (let i = 0; i < subChunkCount; i++) {
    decls.push(`$v${i}: [bigint!]!`);
    aliases.push(`  c${i}: fungible_asset_activities(
    where: {transaction_version: {_in: $v${i}}, is_gas_fee: {_eq: false}}
    limit: ${ANALYTICS_TRANSFER_SUBCHUNK_LIMIT}
  ) {
    transaction_version
    owner_address
    type
  }`);
  }
  return `query AccountAnalyticsTransfers(${decls.join(", ")}) {\n${aliases.join("\n")}\n}`;
}

async function withFallbackTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (timeoutMs <= 0 && !signal) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timerId !== undefined) clearTimeout(timerId);
      signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        signal?.reason ??
          new DOMException("The operation was aborted.", "AbortError"),
      );
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }

    if (timeoutMs > 0) {
      timerId = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          new DOMException(
            `Analytics request timed out after ${timeoutMs}ms`,
            "TimeoutError",
          ),
        );
      }, timeoutMs);
    }

    signal?.addEventListener("abort", onAbort, {once: true});

    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
    );
  });
}

export type AbortableQueryOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  fetcher?: FetchLike;
};

/**
 * Execute an indexer GraphQL query with real `AbortController` cancellation
 * when the client exposes a configured indexer URL, falling back cleanly to
 * `client.queryIndexer` for lightweight mock clients in unit tests.
 */
export async function executeAbortableIndexerQuery<T extends object>(
  client: AbortableIndexerClient,
  query: string,
  variables: Record<string, unknown>,
  options: AbortableQueryOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? HEATMAP_BATCH_TIMEOUT_MS;
  const externalSignal = options.signal;
  throwIfAborted(externalSignal);

  const indexerUrl = client.config?.indexer?.trim();
  const fetchImpl =
    options.fetcher ?? (typeof fetch === "function" ? fetch : undefined);

  if (indexerUrl && fetchImpl) {
    const controller = new AbortController();
    let timedOut = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const onExternalAbort = () => {
      controller.abort(
        externalSignal?.reason ??
          new DOMException("The operation was aborted.", "AbortError"),
      );
    };

    externalSignal?.addEventListener("abort", onExternalAbort, {once: true});

    if (timeoutMs > 0) {
      timerId = setTimeout(() => {
        timedOut = true;
        controller.abort(
          new DOMException(
            `Analytics request timed out after ${timeoutMs}ms`,
            "TimeoutError",
          ),
        );
      }, timeoutMs);
    }

    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    const extraHeaders = client.config?.clientConfig?.HEADERS;
    if (extraHeaders) {
      for (const [k, v] of Object.entries(extraHeaders)) {
        if (v !== undefined && v !== null) {
          headers[k] = String(v);
        }
      }
    }
    Object.assign(
      headers,
      aptosGatewayApiKeyHeaders(client.config?.clientConfig?.API_KEY),
    );

    let response: Response;
    try {
      response = await fetchImpl(indexerUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({query, variables}),
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        throw new DOMException(
          `Analytics request timed out after ${timeoutMs}ms`,
          "TimeoutError",
        );
      }
      throwIfAborted(externalSignal);
      throw error;
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }

    if (response.status === 429) {
      emitRateLimit();
      throw Object.assign(new Error("Indexer rate limit exceeded (HTTP 429)"), {
        status: 429,
        headers: response.headers,
      });
    }

    if (!response.ok) {
      let detail = "";
      try {
        const text = await response.text();
        if (text) detail = `: ${text.slice(0, 200)}`;
      } catch {
        // Ignore body read failures on non-OK HTTP responses.
      }
      throw Object.assign(
        new Error(`Indexer request failed (HTTP ${response.status})${detail}`),
        {status: response.status, headers: response.headers},
      );
    }

    const payload = (await response.json()) as {
      data?: T;
      errors?: Array<{message?: string}>;
    };

    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      const combined = payload.errors
        .map((e) => e.message ?? "Unknown GraphQL error")
        .join("; ");
      const gqlError = new Error(combined);
      if (isRateLimitLike(gqlError)) {
        emitRateLimit();
        throw Object.assign(gqlError, {status: 429, headers: response.headers});
      }
      throw gqlError;
    }

    return (payload.data ?? {}) as T;
  }

  try {
    return await withFallbackTimeout(
      client.queryIndexer<T>({
        query: {query, variables},
      }),
      timeoutMs,
      externalSignal,
    );
  } catch (error) {
    if (isRateLimitLike(error)) {
      emitRateLimit();
    }
    throw error;
  }
}

export type FetchAccountAnalyticsCorePageOptions = {
  cursor?: number;
  pageSize?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetcher?: FetchLike;
};

/**
 * Fetch a single lightweight core page (`account_transactions` + `user_transaction`
 * only, no `fungible_asset_activities` join) for fast first paint and progressive
 * keyset pagination.
 */
export async function fetchAccountAnalyticsCorePage(
  client: AbortableIndexerClient,
  addr64Hash: string,
  options: FetchAccountAnalyticsCorePageOptions = {},
): Promise<AccountAnalyticsCorePage> {
  const pageSize = options.pageSize ?? HEATMAP_PAGE_SIZE;
  const cursor = options.cursor;
  const hasCursor = cursor !== undefined;
  const query = buildAnalyticsCorePageQuery(hasCursor);
  const variables: Record<string, string | number> = hasCursor
    ? {address: addr64Hash, limit: pageSize, cursor}
    : {address: addr64Hash, limit: pageSize};

  const data = await executeAbortableIndexerQuery<{
    account_transactions?: AccountTxnCoreRow[] | null;
  }>(client, query, variables, {
    timeoutMs: options.timeoutMs,
    signal: options.signal,
    fetcher: options.fetcher,
  });

  throwIfAborted(options.signal);

  const rows = Array.isArray(data?.account_transactions)
    ? data.account_transactions
    : [];
  const seenVersions = new Set<number>();
  const transactions: AccountHeatmapTransaction[] = [];
  let lowestVersion: number | undefined;

  for (const row of rows) {
    const version = Number(row.transaction_version);
    if (!Number.isFinite(version)) continue;

    if (lowestVersion === undefined || version < lowestVersion) {
      lowestVersion = version;
    }

    if (seenVersions.has(version)) continue;
    seenVersions.add(version);

    const ut = row.user_transaction;
    const timestampMs = parseIndexerTimestampMs(ut?.timestamp);
    if (timestampMs === null) continue;

    const sender = tryStandardizeAddress(ut?.sender ?? "");
    const entryFunctionId = ut?.entry_function_id_str?.trim() || undefined;
    const parsedFn = parseEntryFunctionParts(entryFunctionId);
    const contractAddress =
      tryStandardizeAddress(ut?.entry_function_contract_address ?? "") ??
      parsedFn.contractAddress;
    const moduleName =
      ut?.entry_function_module_name?.trim() || parsedFn.moduleName;
    const functionName =
      ut?.entry_function_function_name?.trim() || parsedFn.functionName;

    transactions.push({
      version,
      timestampMs,
      ...(sender ? {sender} : {}),
      ...(entryFunctionId ? {entryFunctionId} : {}),
      ...(contractAddress ? {contractAddress} : {}),
      ...(moduleName ? {moduleName} : {}),
      ...(functionName ? {functionName} : {}),
    });
  }

  const reachedEnd = rows.length < pageSize || lowestVersion === undefined;

  return {
    transactions,
    rawRowCount: rows.length,
    lowestVersion,
    reachedEnd,
  };
}

/**
 * Flatten progressive core pages into a deduplicated transaction array with
 * immutable per-page version chunks for stable lazy-enrichment caching.
 */
export function flattenAccountAnalyticsPages(
  pages: readonly AccountAnalyticsCorePage[],
  options: {
    isPartialError?: boolean;
    maxPages?: number;
    maxTransactions?: number;
  } = {},
): AccountTransactionHeatmapData {
  const maxPages = options.maxPages ?? HEATMAP_MAX_PAGES;
  const maxTransactions = options.maxTransactions ?? HEATMAP_MAX_TRANSACTIONS;
  const isPartialError = options.isPartialError ?? false;

  const seenVersions = new Set<number>();
  const transactions: AccountHeatmapTransaction[] = [];
  const pageVersionChunks: number[][] = [];
  let sampledRawRows = 0;

  for (const page of pages) {
    sampledRawRows += page.rawRowCount;
    const pageVersions: number[] = [];
    for (const tx of page.transactions) {
      if (seenVersions.has(tx.version)) continue;
      seenVersions.add(tx.version);
      transactions.push(tx);
      pageVersions.push(tx.version);
    }
    if (pageVersions.length > 0) {
      pageVersionChunks.push(pageVersions);
    }
  }

  const pagesLoaded = pages.length;
  const lastPage = pages[pagesLoaded - 1];
  const reachedEnd = !lastPage || lastPage.reachedEnd;
  const hasMore = !reachedEnd && pagesLoaded < maxPages;

  return {
    transactions,
    sampledRawRows,
    pagesLoaded,
    hasMore,
    isTruncated: !reachedEnd || isPartialError,
    isPartialError,
    maxTransactions,
    pageVersionChunks,
  };
}

export function accountTransactionHeatmapInfiniteQueryOptions(
  addr64Hash: string | undefined,
  client: AbortableIndexerClient,
  networkValue: string,
  enabled: boolean,
) {
  return infiniteQueryOptions({
    queryKey: ["accountTransactionHeatmap", addr64Hash, networkValue] as const,
    initialPageParam: undefined as number | undefined,
    queryFn: ({pageParam, signal}) =>
      fetchAccountAnalyticsCorePage(client, addr64Hash ?? "", {
        cursor: pageParam,
        signal,
      }),
    getNextPageParam: (lastPage, allPages) => {
      if (lastPage.reachedEnd || allPages.length >= HEATMAP_MAX_PAGES) {
        return undefined;
      }
      return lastPage.lowestVersion;
    },
    enabled: Boolean(addr64Hash) && enabled,
    staleTime: HEATMAP_STALE_TIME,
    gcTime: HEATMAP_GC_TIME,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: shouldRefetchAnalyticsOnMount,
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

  const query = useInfiniteQuery(
    accountTransactionHeatmapInfiniteQueryOptions(
      addr64Hash,
      client,
      networkValue,
      enabled,
    ),
  );

  const data = useMemo(
    () =>
      query.data
        ? flattenAccountAnalyticsPages(query.data.pages, {
            isPartialError: query.isFetchNextPageError,
          })
        : undefined,
    [query.data, query.isFetchNextPageError],
  );

  return {
    data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
  };
}

function buildVersionChunkKey(versions: readonly number[]): string {
  if (versions.length === 0) return "empty";
  return `${versions[0]}-${versions[versions.length - 1]}-${versions.length}`;
}

function resolveVersionChunks(
  transactions: readonly AccountHeatmapTransaction[],
  pageVersionChunks: readonly number[][] | undefined,
  fallbackChunkSize: number,
): number[][] {
  if (pageVersionChunks && pageVersionChunks.length > 0) {
    return pageVersionChunks.filter((chunk) => chunk.length > 0);
  }
  if (transactions.length === 0) return [];
  const chunks: number[][] = [];
  for (let i = 0; i < transactions.length; i += fallbackChunkSize) {
    chunks.push(
      transactions.slice(i, i + fallbackChunkSize).map((tx) => tx.version),
    );
  }
  return chunks;
}

/**
 * Fetch actual on-chain gas fees for a single chunk of up to 100 versions via
 * `fungible_asset_activities(where: {transaction_version: {_in: $versions}, is_gas_fee: {_eq: true}})`.
 */
export async function fetchAccountAnalyticsGasChunk(
  client: AbortableIndexerClient,
  addr64Hash: string,
  versions: readonly number[],
  senderByVersion: ReadonlyMap<number, string | undefined>,
  options: AbortableQueryOptions = {},
): Promise<AccountAnalyticsGasMap> {
  if (versions.length === 0) return {};

  const query = buildAnalyticsGasFeesQuery();
  const data = await executeAbortableIndexerQuery<{
    fungible_asset_activities?: GasActivityRow[] | null;
  }>(
    client,
    query,
    {
      versions: [...versions],
      limit: Math.min(versions.length, HEATMAP_PAGE_SIZE),
    },
    options,
  );

  const rows = Array.isArray(data?.fungible_asset_activities)
    ? data.fungible_asset_activities
    : [];
  const gasByVersion: AccountAnalyticsGasMap = {};

  for (const row of rows) {
    const version = Number(row.transaction_version);
    if (!Number.isFinite(version)) continue;
    const rawAmount = Number(row.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;

    const existing = gasByVersion[version] ?? {
      gasFeeOctas: 0,
      txGasFeeOctas: 0,
    };
    existing.txGasFeeOctas += rawAmount;

    const payer =
      tryStandardizeAddress(row.gas_fee_payer_address ?? "") ??
      tryStandardizeAddress(row.owner_address ?? "") ??
      senderByVersion.get(version);
    if (payer === addr64Hash) {
      existing.gasFeeOctas += rawAmount;
    }

    gasByVersion[version] = existing;
  }

  return gasByVersion;
}

export function accountAnalyticsGasChunkQueryOptions(
  addr64Hash: string | undefined,
  client: AbortableIndexerClient,
  networkValue: string,
  versions: readonly number[],
  senderByVersion: ReadonlyMap<number, string | undefined>,
  enabled: boolean,
) {
  const chunkKey = buildVersionChunkKey(versions);
  return queryOptions({
    queryKey: [
      "accountAnalyticsGasChunk",
      addr64Hash,
      networkValue,
      chunkKey,
    ] as const,
    queryFn: ({signal}) =>
      fetchAccountAnalyticsGasChunk(
        client,
        addr64Hash ?? "",
        versions,
        senderByVersion,
        {signal},
      ),
    enabled: Boolean(addr64Hash) && enabled && versions.length > 0,
    staleTime: HEATMAP_STALE_TIME,
    gcTime: HEATMAP_GC_TIME,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: shouldRefetchAnalyticsOnMount,
  });
}

/**
 * Lazily enrich loaded core transactions with actual gas fees ONLY when the
 * `Gas & Activity` sub-tab is active. Each loaded core page forms an immutable
 * cache chunk so clicking "Load older history" never refetches earlier chunks.
 */
export function useGetAccountAnalyticsGas(
  address: string,
  transactions: readonly AccountHeatmapTransaction[],
  options: {
    enabled?: boolean;
    pageVersionChunks?: readonly number[][];
  } = {},
) {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();
  const enabled =
    (options.enabled ?? true) && isGraphqlSupported && transactions.length > 0;

  const senderByVersion = useMemo(() => {
    const map = new Map<number, string | undefined>();
    for (const tx of transactions) {
      map.set(tx.version, tx.sender);
    }
    return map;
  }, [transactions]);

  const chunks = useMemo(
    () =>
      resolveVersionChunks(
        transactions,
        options.pageVersionChunks,
        ANALYTICS_GAS_CHUNK_SIZE,
      ),
    [transactions, options.pageVersionChunks],
  );

  const results = useQueries({
    queries: chunks.map((versions) =>
      accountAnalyticsGasChunkQueryOptions(
        addr64Hash,
        client,
        networkValue,
        versions,
        senderByVersion,
        enabled,
      ),
    ),
  });

  const mergedGasMap = useMemo(() => {
    const merged: AccountAnalyticsGasMap = {};
    for (const res of results) {
      if (!res.data) continue;
      for (const [verStr, entry] of Object.entries(res.data)) {
        merged[Number(verStr)] = entry;
      }
    }
    return merged;
  }, [results]);

  const enrichedTransactions = useMemo<AccountHeatmapTransaction[]>(
    () =>
      transactions.map((tx) => {
        const gas = mergedGasMap[tx.version];
        if (!gas) return tx;
        return {
          ...tx,
          ...(gas.gasFeeOctas > 0 ? {gasFeeOctas: gas.gasFeeOctas} : {}),
          ...(gas.txGasFeeOctas > 0 ? {txGasFeeOctas: gas.txGasFeeOctas} : {}),
        };
      }),
    [transactions, mergedGasMap],
  );

  const isLoading =
    enabled && results.length > 0 && results.every((r) => r.isLoading);
  const isFetching = enabled && results.some((r) => r.isFetching);
  const isError =
    enabled && results.length > 0 && results.every((r) => r.isError);

  const refetch = async () => {
    await Promise.all(results.map((r) => r.refetch()));
  };

  return {
    transactions: enrichedTransactions,
    isLoading,
    isFetching,
    isError,
    refetch,
  };
}

/**
 * Fetch non-gas fungible-asset transfer rows for a page of up to 100 versions
 * in a single GraphQL request using aliased sub-chunks of 10 versions each.
 */
export async function fetchAccountAnalyticsTransfersChunk(
  client: AbortableIndexerClient,
  versions: readonly number[],
  options: AbortableQueryOptions = {},
): Promise<AccountAnalyticsTransferMap> {
  if (versions.length === 0) return {};

  const subChunks: number[][] = [];
  for (let i = 0; i < versions.length; i += ANALYTICS_TRANSFER_SUBCHUNK_SIZE) {
    subChunks.push(versions.slice(i, i + ANALYTICS_TRANSFER_SUBCHUNK_SIZE));
  }

  const query = buildAnalyticsTransfersQuery(subChunks.length);
  const variables: Record<string, number[]> = {};
  subChunks.forEach((slice, idx) => {
    variables[`v${idx}`] = slice;
  });

  const data = await executeAbortableIndexerQuery<
    Record<string, AccountAnalyticsTransferRow[] | null | undefined>
  >(client, query, variables, options);

  const transfersByVersion: AccountAnalyticsTransferMap = {};
  for (let i = 0; i < subChunks.length; i++) {
    const rows = data?.[`c${i}`];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const version = Number(row.transaction_version);
      if (!Number.isFinite(version)) continue;
      let list = transfersByVersion[version];
      if (!list) {
        list = [];
        transfersByVersion[version] = list;
      }
      list.push({
        owner_address: row.owner_address,
        type: row.type,
      });
    }
  }

  return transfersByVersion;
}

export function accountAnalyticsTransfersChunkQueryOptions(
  addr64Hash: string | undefined,
  client: AbortableIndexerClient,
  networkValue: string,
  versions: readonly number[],
  enabled: boolean,
) {
  const chunkKey = buildVersionChunkKey(versions);
  return queryOptions({
    queryKey: [
      "accountAnalyticsTransfersChunk",
      addr64Hash,
      networkValue,
      chunkKey,
    ] as const,
    queryFn: ({signal}) =>
      fetchAccountAnalyticsTransfersChunk(client, versions, {signal}),
    enabled: Boolean(addr64Hash) && enabled && versions.length > 0,
    staleTime: HEATMAP_STALE_TIME,
    gcTime: HEATMAP_GC_TIME,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: shouldRefetchAnalyticsOnMount,
  });
}

/**
 * Lazily enrich loaded core transactions with directional counterparty
 * transfer activities ONLY when `Top Counterparties` is active. Immediately
 * renders baseline `sender` + `contractAddress` counterparties before transfer
 * enrichment completes and caches each page chunk independently.
 */
export function useGetAccountAnalyticsCounterparties(
  address: string,
  transactions: readonly AccountHeatmapTransaction[],
  options: {
    enabled?: boolean;
    pageVersionChunks?: readonly number[][];
  } = {},
) {
  const addr64Hash = tryStandardizeAddress(address);
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();
  const enabled =
    (options.enabled ?? true) && isGraphqlSupported && transactions.length > 0;

  const chunks = useMemo(
    () =>
      resolveVersionChunks(
        transactions,
        options.pageVersionChunks,
        HEATMAP_PAGE_SIZE,
      ),
    [transactions, options.pageVersionChunks],
  );

  const results = useQueries({
    queries: chunks.map((versions) =>
      accountAnalyticsTransfersChunkQueryOptions(
        addr64Hash,
        client,
        networkValue,
        versions,
        enabled,
      ),
    ),
  });

  const mergedTransfers = useMemo(() => {
    const merged: AccountAnalyticsTransferMap = {};
    for (const res of results) {
      if (!res.data) continue;
      for (const [verStr, list] of Object.entries(res.data)) {
        merged[Number(verStr)] = list;
      }
    }
    return merged;
  }, [results]);

  const enrichedTransactions = useMemo<AccountHeatmapTransaction[]>(() => {
    if (!addr64Hash) return [...transactions];
    return transactions.map((tx) => {
      const activities = mergedTransfers[tx.version];
      if (!activities && tx.counterparties && tx.counterparties.length > 0) {
        return tx;
      }
      const counterparties = extractCounterpartiesFromActivities(
        addr64Hash,
        tx.sender,
        tx.contractAddress,
        activities,
      );
      return {
        ...tx,
        ...(counterparties.length > 0 ? {counterparties} : {}),
      };
    });
  }, [addr64Hash, transactions, mergedTransfers]);

  const isFetching = enabled && results.some((r) => r.isFetching);
  const isError =
    enabled && results.length > 0 && results.every((r) => r.isError);

  const refetch = async () => {
    await Promise.all(results.map((r) => r.refetch()));
  };

  return {
    transactions: enrichedTransactions,
    isFetching,
    isError,
    refetch,
  };
}
