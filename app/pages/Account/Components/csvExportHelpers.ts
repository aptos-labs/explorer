import {isNonRetryableError, parseRetryAfterMs} from "../../../api/client";
import {isRateLimitLike} from "../../../context/rate-limit/rateLimitEvents";

export const CSV_EXPORT_BATCH_SIZE = 4;
export const CSV_EXPORT_BATCH_DELAY_MS = 250;
export const CSV_EXPORT_PARTIAL_BATCH_DELAY_MS = 500;
export const CSV_EXPORT_RATE_LIMIT_CIRCUIT_BREAKER_THRESHOLD = 3;

const MAX_BACKOFF_DELAY_MS = 60_000;
const MIN_RATE_LIMIT_DELAY_MS = 1_000;

export type RateLimitCircuitBreaker = {
  recordRateLimit: () => void;
  recordSuccess: () => void;
  isOpen: () => boolean;
  consecutiveRateLimits: () => number;
};

export function createRateLimitCircuitBreaker(
  threshold: number = CSV_EXPORT_RATE_LIMIT_CIRCUIT_BREAKER_THRESHOLD,
): RateLimitCircuitBreaker {
  let consecutive = 0;
  return {
    recordRateLimit: () => {
      consecutive += 1;
    },
    recordSuccess: () => {
      consecutive = 0;
    },
    isOpen: () => consecutive >= threshold,
    consecutiveRateLimits: () => consecutive,
  };
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" ||
      (typeof DOMException !== "undefined" &&
        error instanceof DOMException &&
        error.name === "AbortError"))
  );
}

export function isCsvExportRateLimitError(error: unknown): boolean {
  if (isRateLimitLike(error)) {
    return true;
  }
  if (error && typeof error === "object") {
    const errorObj = error as Record<string, unknown>;
    if (errorObj.statusCode === 429) {
      return true;
    }
    if (errorObj.networkError && typeof errorObj.networkError === "object") {
      const networkError = errorObj.networkError as Record<string, unknown>;
      if (networkError.statusCode === 429) {
        return true;
      }
      if (networkError.result && typeof networkError.result === "object") {
        const result = networkError.result as Record<string, unknown>;
        if (
          Array.isArray(result.errors) &&
          result.errors.some(
            (e: unknown) =>
              e &&
              typeof e === "object" &&
              typeof (e as Record<string, unknown>).message === "string" &&
              ((e as Record<string, unknown>).message as string)
                .toLowerCase()
                .includes("rate limit"),
          )
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function abortableSleep(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, {once: true});
  });
}

export async function retryCsvExportRequest<T>(
  fn: () => Promise<T>,
  options: {
    maxRetries?: number;
    baseDelayMs?: number;
    signal?: AbortSignal;
    circuitBreaker?: RateLimitCircuitBreaker;
    sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  } = {},
): Promise<T> {
  const {
    maxRetries = 3,
    baseDelayMs = 1_000,
    signal,
    circuitBreaker,
    sleepFn = abortableSleep,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (circuitBreaker?.isOpen()) {
      throw Object.assign(new Error("Export paused: upstream rate limit hit"), {
        status: 429,
      });
    }

    try {
      const value = await fn();
      circuitBreaker?.recordSuccess();
      return value;
    } catch (error) {
      lastError = error;

      if (signal?.aborted || isAbortError(error)) {
        throw error;
      }

      const isRateLimit = isCsvExportRateLimitError(error);

      // Fail fast on client errors (400/401/403/404/410) — never retry them.
      if (!isRateLimit && isNonRetryableError(error)) {
        throw error;
      }

      if (isRateLimit) {
        circuitBreaker?.recordRateLimit();
        if (circuitBreaker?.isOpen() || attempt >= maxRetries - 1) {
          throw error;
        }
        const retryAfterMs = parseRetryAfterMs(error);
        const exponentialMs = Math.max(
          MIN_RATE_LIMIT_DELAY_MS,
          baseDelayMs * 2 ** attempt,
        );
        const delayMs = Math.min(
          Math.max(retryAfterMs ?? 0, exponentialMs),
          MAX_BACKOFF_DELAY_MS,
        );
        await sleepFn(delayMs, signal);
        continue;
      }

      if (attempt < maxRetries - 1) {
        const delayMs = Math.min(
          baseDelayMs * (attempt + 1),
          MAX_BACKOFF_DELAY_MS,
        );
        await sleepFn(delayMs, signal);
      } else {
        throw error;
      }
    }
  }

  throw lastError;
}
