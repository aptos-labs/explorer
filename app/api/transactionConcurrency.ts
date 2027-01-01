/**
 * Shared concurrency cap for fullnode `getTransaction` REST calls so fallback
 * transaction tables never burst 20-25 simultaneous requests against Geomi.
 */
export const MAX_CONCURRENT_TRANSACTION_FETCHES = 6;

type QueuedWaiter = {
  run: () => void;
  cancel: () => void;
};

let activeTransactionFetches = 0;
const transactionFetchQueue: QueuedWaiter[] = [];

function createAbortError(signal?: AbortSignal): unknown {
  if (signal?.reason !== undefined) {
    return signal.reason;
  }
  return new DOMException("The operation was aborted.", "AbortError");
}

/**
 * Run `fn` once an active slot under `limit` is available.
 * If `signal` aborts before a slot is acquired, the queued waiter is removed
 * immediately so paginated-away tables never fire stale REST requests.
 */
export async function runWithTransactionConcurrencyLimit<T>(
  fn: () => Promise<T>,
  limit: number = MAX_CONCURRENT_TRANSACTION_FETCHES,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  const effectiveLimit = Math.max(1, Math.floor(limit));

  if (activeTransactionFetches >= effectiveLimit) {
    await new Promise<void>((resolve, reject) => {
      const waiter: QueuedWaiter = {
        run: () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        },
        cancel: () => {
          signal?.removeEventListener("abort", onAbort);
          reject(createAbortError(signal));
        },
      };

      const onAbort = () => {
        const idx = transactionFetchQueue.indexOf(waiter);
        if (idx !== -1) {
          transactionFetchQueue.splice(idx, 1);
        }
        waiter.cancel();
      };

      if (signal) {
        signal.addEventListener("abort", onAbort, {once: true});
      }
      transactionFetchQueue.push(waiter);
    });
  }

  if (signal?.aborted) {
    const next = transactionFetchQueue.shift();
    next?.run();
    throw createAbortError(signal);
  }

  activeTransactionFetches += 1;
  try {
    return await fn();
  } finally {
    activeTransactionFetches -= 1;
    const next = transactionFetchQueue.shift();
    next?.run();
  }
}
