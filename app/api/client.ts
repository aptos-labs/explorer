import type {MoveValue} from "@aptos-labs/ts-sdk";
import type {Types} from "~/types/aptos";
import {
  emitRateLimit,
  isRateLimitLike,
} from "../context/rate-limit/rateLimitEvents";
import type {AptosSdkClient} from "./aptosSdkClient";
import {
  fetchTransactionFromArchival,
  headersFromAptosClient,
  isKnownPrunedVersion,
  networkNameFromAptosClient,
  seedArchivalInfoFromError,
  seedPrunedWatermarkFromLedgerInfo,
} from "./archivalNode";
import {getTransactionFromIndexer} from "./indexerTransaction";
import {isPrunedOrNotFoundError} from "./prunedTransaction";

export enum ResponseErrorType {
  NOT_FOUND = "Not Found",
  INVALID_INPUT = "Invalid Input",
  UNHANDLED = "Unhandled",
  TOO_MANY_REQUESTS = "Too Many Requests",
}

export type ResponseError = {
  type: ResponseErrorType;
  message?: string;
  status?: number;
  retryAfterMs?: number;
};

const MAX_RETRY_AFTER_MS = 60_000;
const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404, 410, 429]);

/**
 * Parse a `Retry-After` HTTP header (delta-seconds or HTTP-date) into ms,
 * clamped to `[0, MAX_RETRY_AFTER_MS]`. Returns `undefined` when absent/invalid.
 */
export function parseRetryAfterHeader(
  headerValue: string | null | undefined,
  nowMs: number = Date.now(),
): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
    }
    return undefined;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.min(Math.max(0, parsedDate - nowMs), MAX_RETRY_AFTER_MS);
  }
  return undefined;
}

/** Extract `Retry-After` delay (ms) from a Response, SDK error, or ResponseError. */
export function parseRetryAfterMs(
  error: unknown,
  nowMs: number = Date.now(),
): number | undefined {
  if (!error || typeof error !== "object") return undefined;

  if (
    "retryAfterMs" in error &&
    typeof (error as {retryAfterMs?: unknown}).retryAfterMs === "number" &&
    Number.isFinite((error as {retryAfterMs: number}).retryAfterMs)
  ) {
    return Math.min(
      Math.max(0, (error as {retryAfterMs: number}).retryAfterMs),
      MAX_RETRY_AFTER_MS,
    );
  }

  if ("headers" in error) {
    const headers = (error as {headers?: unknown}).headers;
    if (headers instanceof Headers) {
      return parseRetryAfterHeader(headers.get("retry-after"), nowMs);
    }
    if (headers && typeof headers === "object") {
      for (const [key, val] of Object.entries(
        headers as Record<string, unknown>,
      )) {
        if (key.toLowerCase() === "retry-after" && typeof val === "string") {
          return parseRetryAfterHeader(val, nowMs);
        }
      }
    }
  }

  return undefined;
}

/**
 * True for client/rate-limit/pruned/timeout/abort failures that must fail fast
 * instead of amplifying upstream request volume (`400`, `401`, `403`, `404`,
 * `410`, `429`, `TimeoutError`, `AbortError`).
 */
export function isNonRetryableError(error: unknown): boolean {
  if (!error) return false;
  if (isNotFoundError(error) || isRateLimitLike(error)) {
    return true;
  }
  if (typeof error === "object" && error !== null) {
    if ("name" in error) {
      const name = (error as {name?: unknown}).name;
      if (name === "TimeoutError" || name === "AbortError") {
        return true;
      }
    }
    if ("type" in error) {
      const errorType = (error as ResponseError).type;
      if (
        errorType === ResponseErrorType.INVALID_INPUT ||
        errorType === ResponseErrorType.NOT_FOUND ||
        errorType === ResponseErrorType.TOO_MANY_REQUESTS
      ) {
        return true;
      }
    }
    if ("status" in error) {
      const status = (error as {status?: unknown}).status;
      if (
        typeof status === "number" &&
        NON_RETRYABLE_HTTP_STATUSES.has(status)
      ) {
        return true;
      }
    }
  }
  const message = errorMessage(error);
  if (message && /\b(400|401|403|404|410|429)\b/.test(message)) {
    return true;
  }
  return false;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as {message: unknown}).message === "string"
  ) {
    return (error as {message: string}).message;
  }
  return "";
}

/**
 * True for typed `NOT_FOUND` errors and HTTP/API 404-shaped failures.
 * Layout probes for missing Move resources (ObjectCore, Token, Multisig)
 * 404 in the common case and must not be treated as page-level failures.
 */
export function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if (
    "type" in error &&
    (error as ResponseError).type === ResponseErrorType.NOT_FOUND
  ) {
    return true;
  }
  if ("status" in error && (error as {status: unknown}).status === 404) {
    return true;
  }
  const message = errorMessage(error).toLowerCase();
  if (!message) return false;
  return message.includes("not found") || /\b404\b/.test(message);
}

/** Normalize unknown query/API failures into the explorer `ResponseError` shape. */
export function toResponseError(error: unknown): ResponseError {
  if (
    error &&
    typeof error === "object" &&
    "type" in error &&
    Object.values(ResponseErrorType).includes(
      (error as ResponseError).type as ResponseErrorType,
    )
  ) {
    return {
      type: (error as ResponseError).type,
      message: (error as ResponseError).message,
    };
  }
  if (isNotFoundError(error)) {
    return {
      type: ResponseErrorType.NOT_FOUND,
      message: errorMessage(error) || undefined,
    };
  }
  return {
    type: ResponseErrorType.UNHANDLED,
    message: errorMessage(error) || String(error),
  };
}

/**
 * Wraps a promise with error handling and rate limit detection.
 *
 * @param promise - The promise to wrap
 * @returns Promise that resolves with the result or throws a ResponseError
 */
export async function withResponseError<T>(promise: Promise<T>): Promise<T> {
  return await promise.catch((error: unknown) => {
    // Log error for debugging
    if (process.env.NODE_ENV === "development") {
      console.error("API Error:", error);
    }

    // Handle Response objects (fetch API errors)
    if (typeof error === "object" && error !== null && "status" in error) {
      const response = error as Response;
      if (response.status === 404 || response.status === 410) {
        throw {
          type: ResponseErrorType.NOT_FOUND,
          message:
            response.status === 410
              ? "Transaction has been pruned from the fullnode."
              : undefined,
        };
      }
      if (response.status === 429) {
        emitRateLimit();
        const retryAfterMs = parseRetryAfterMs(response);
        throw retryAfterMs !== undefined
          ? {type: ResponseErrorType.TOO_MANY_REQUESTS, retryAfterMs}
          : {type: ResponseErrorType.TOO_MANY_REQUESTS};
      }
      if (response.status === 400) {
        const detail =
          response.statusText || (error instanceof Error ? error.message : "");
        throw {
          type: ResponseErrorType.INVALID_INPUT,
          message: detail ? `Invalid request: ${detail}` : "Invalid request",
        };
      }
      if (response.status === 401 || response.status === 403) {
        throw {
          type: ResponseErrorType.UNHANDLED,
          status: response.status,
          message: response.statusText || `HTTP ${response.status}`,
        };
      }
    }

    // Handle Error objects
    if (error instanceof Error) {
      const errorMessage = error.message.toLowerCase();
      if (
        errorMessage.includes(ResponseErrorType.TOO_MANY_REQUESTS.toLowerCase())
      ) {
        emitRateLimit();
        throw {
          type: ResponseErrorType.TOO_MANY_REQUESTS,
        };
      }
      throw {
        type: ResponseErrorType.UNHANDLED,
        message: error.message,
      };
    }

    // Handle unknown error types
    throw {
      type: ResponseErrorType.UNHANDLED,
      message: error instanceof Error ? error.message : String(error),
    };
  });
}

/**
 * Check if an error is a rate limit error
 */
export function isRateLimitError(error: unknown): boolean {
  if (
    error &&
    typeof error === "object" &&
    "type" in error &&
    (error as ResponseError).type === ResponseErrorType.TOO_MANY_REQUESTS
  ) {
    return true;
  }
  return false;
}

async function fetchTransactionFromFullnode(
  txnHashOrVersion: string,
  client: AptosSdkClient,
): Promise<Types.Transaction> {
  if (/^\d+$/.test(txnHashOrVersion)) {
    const txn = await client.getTransactionByVersion({
      ledgerVersion: BigInt(txnHashOrVersion),
    });
    return txn as unknown as Types.Transaction;
  }
  const txn = await client.getTransactionByHash({
    transactionHash: txnHashOrVersion,
  });
  return txn as unknown as Types.Transaction;
}

function isUnauthorizedApiError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as {status: unknown}).status === 401
  );
}

/**
 * True when the serving fullnode (including the SDK's credentialed archival
 * retry) could not return history: prune/404, or 401 from a same-site archive
 * that rejects the explorer API key.
 */
export function shouldTryHistoricalFallback(error: unknown): boolean {
  return isPrunedOrNotFoundError(error) || isUnauthorizedApiError(error);
}

/**
 * After the serving fullnode misses, try the archive node without credentials,
 * then reconstruct from the indexer (when it can answer). Archive REST keeps
 * the full transaction/block body; indexer GraphQL omits payload arguments,
 * events, hashes, and write-set resources.
 */
export async function recoverHistoricalData<T>(
  error: unknown,
  tryArchival?: () => Promise<T | null>,
  tryIndexer?: () => Promise<T | null>,
): Promise<T | undefined> {
  if (!shouldTryHistoricalFallback(error)) return undefined;

  if (tryArchival) {
    try {
      const archived = await tryArchival();
      if (archived) return archived;
    } catch {
      // Archival misses should fall through to the indexer or original REST error.
    }
  }

  if (tryIndexer) {
    try {
      const indexed = await tryIndexer();
      if (indexed) return indexed;
    } catch {
      // Indexer failures should not hide the original REST error.
    }
  }

  return undefined;
}

function fetchTransactionFromArchiveNode(
  txnHashOrVersion: string,
  client: AptosSdkClient,
): Promise<Types.Transaction | null> {
  const fullnode = client.config?.fullnode;
  if (!fullnode) return Promise.resolve(null);
  return fetchTransactionFromArchival(
    fullnode,
    txnHashOrVersion,
    headersFromAptosClient(client),
    undefined,
    networkNameFromAptosClient(client),
  ).then((archived) => (archived ? (archived as Types.Transaction) : null));
}

/**
 * Fetch transaction by hash or version.
 *
 * 1. Serving public fullnode REST (the SDK retries `410 Gone` against the
 *    advertised archival endpoint, forwarding credentials when the archive is
 *    same-site).
 * 2. Archive node REST **without** credentials (pruned hashes/versions, or a
 *    401 from the SDK archive retry).
 * 3. Indexer GraphQL reconstruction for numeric versions only (no hash column)
 *    when the archive also misses. The indexer omits payload arguments, events,
 *    hashes, and write-set resources.
 */
export async function getTransaction(
  txnHashOrVersion: string,
  client: AptosSdkClient,
): Promise<Types.Transaction> {
  const fullnode = client.config?.fullnode;
  if (fullnode && isKnownPrunedVersion(fullnode, txnHashOrVersion)) {
    try {
      const archived = await fetchTransactionFromArchiveNode(
        txnHashOrVersion,
        client,
      );
      if (archived) return archived;
    } catch {
      // Fall through to fullnode + indexer recovery when direct archival misses.
    }
  }

  try {
    return await fetchTransactionFromFullnode(txnHashOrVersion, client);
  } catch (error) {
    seedArchivalInfoFromError(fullnode, txnHashOrVersion, error);
    const recovered = await recoverHistoricalData(
      error,
      () => fetchTransactionFromArchiveNode(txnHashOrVersion, client),
      () => getTransactionFromIndexer(client, txnHashOrVersion),
    );
    if (recovered) return recovered;
    return withResponseError(Promise.reject(error));
  }
}

/**
 * Fetch account info
 */
export async function getAccount(address: string, client: AptosSdkClient) {
  return withResponseError(client.getAccountInfo({accountAddress: address}));
}

/**
 * Fetch account resources
 */
export async function getAccountResources(
  address: string,
  client: AptosSdkClient,
) {
  return withResponseError(
    client.getAccountResources({accountAddress: address}),
  );
}

/**
 * Fetch account modules
 */
export async function getAccountModules(
  address: string,
  client: AptosSdkClient,
) {
  return withResponseError(client.getAccountModules({accountAddress: address}));
}

/**
 * Fetch block by height
 */
export async function getBlockByHeight(height: number, client: AptosSdkClient) {
  return withResponseError(
    client.getBlockByHeight({
      blockHeight: height,
      options: {withTransactions: true},
    }),
  );
}

/**
 * Fetch latest block
 */
export async function getLedgerInfo(client: AptosSdkClient) {
  const info = await withResponseError(client.getLedgerInfo());
  seedPrunedWatermarkFromLedgerInfo(
    client.config?.fullnode,
    info?.oldest_ledger_version,
    networkNameFromAptosClient(client),
  );
  return info;
}

/**
 * Fetch validators
 */
export async function getValidators(client: AptosSdkClient) {
  return withResponseError(
    client.getAccountResource({
      accountAddress: "0x1",
      resourceType: "0x1::stake::ValidatorSet",
    }),
  );
}

/**
 * View function call
 */
export async function viewFunction<T extends MoveValue[]>(
  client: AptosSdkClient,
  payload: {
    function: `${string}::${string}::${string}`;
    typeArguments?: string[];
    functionArguments?: unknown[];
  },
): Promise<T> {
  return withResponseError(
    client.view<T>({
      payload: {
        function: payload.function,
        typeArguments: payload.typeArguments || [],
        functionArguments:
          (payload.functionArguments as Parameters<
            typeof client.view
          >[0]["payload"]["functionArguments"]) || [],
      },
    }),
  );
}
