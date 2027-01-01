// Covers FEAT-TXLIST-003 / FEAT-ACCOUNT-006 — bounded REST concurrency on fallback transaction fetches
import {describe, expect, it, vi} from "vitest";
import {
  MAX_CONCURRENT_TRANSACTION_FETCHES,
  runWithTransactionConcurrencyLimit,
} from "./transactionConcurrency";

describe("runWithTransactionConcurrencyLimit", () => {
  it("caps in-flight tasks to the configured limit and preserves FIFO order", async () => {
    expect(MAX_CONCURRENT_TRANSACTION_FETCHES).toBe(6);

    let active = 0;
    let peak = 0;
    const startOrder: number[] = [];
    const resolvers: Array<() => void> = [];

    const tasks = Array.from({length: 12}, (_, index) =>
      runWithTransactionConcurrencyLimit(async () => {
        active += 1;
        peak = Math.max(peak, active);
        startOrder.push(index);
        await new Promise<void>((resolve) => {
          resolvers.push(resolve);
        });
        active -= 1;
        return index;
      }, 3),
    );

    // First 3 tasks start immediately; remaining 9 wait in queue.
    await Promise.resolve();
    expect(active).toBe(3);
    expect(startOrder).toEqual([0, 1, 2]);

    // Release tasks one by one until all 12 complete.
    while (resolvers.length > 0) {
      const next = resolvers.shift();
      next?.();
      await Promise.resolve();
      await Promise.resolve();
    }

    const results = await Promise.all(tasks);
    expect(peak).toBe(3);
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(startOrder).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("releases the slot when a task rejects so queued tasks continue", async () => {
    const failing = runWithTransactionConcurrencyLimit(
      () => Promise.reject(new Error("boom")),
      1,
    );
    const succeeding = runWithTransactionConcurrencyLimit(
      () => Promise.resolve("ok"),
      1,
    );

    await expect(failing).rejects.toThrow("boom");
    await expect(succeeding).resolves.toBe("ok");
  });

  it("rejects immediately when AbortSignal is already aborted without calling fn", async () => {
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    const fn = vi.fn(() => Promise.resolve("never"));

    await expect(
      runWithTransactionConcurrencyLimit(fn, 2, controller.signal),
    ).rejects.toThrow("cancelled");
    expect(fn).not.toHaveBeenCalled();
  });

  it("removes queued waiters when AbortSignal aborts while waiting", async () => {
    let releaseFirst: (() => void) | undefined;
    const first = runWithTransactionConcurrencyLimit(
      () =>
        new Promise<string>((resolve) => {
          releaseFirst = () => resolve("first");
        }),
      1,
    );

    const abortController = new AbortController();
    const abortedFn = vi.fn(() => Promise.resolve("aborted"));
    const second = runWithTransactionConcurrencyLimit(
      abortedFn,
      1,
      abortController.signal,
    );

    const thirdFn = vi.fn(() => Promise.resolve("third"));
    const third = runWithTransactionConcurrencyLimit(thirdFn, 1);

    // Abort the second task while it is still queued behind the first.
    abortController.abort();
    await expect(second).rejects.toThrow();
    expect(abortedFn).not.toHaveBeenCalled();

    releaseFirst?.();
    await expect(first).resolves.toBe("first");
    await expect(third).resolves.toBe("third");
    expect(thirdFn).toHaveBeenCalledTimes(1);
    expect(abortedFn).not.toHaveBeenCalled();
  });
});
