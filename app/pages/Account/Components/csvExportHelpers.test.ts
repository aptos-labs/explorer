import {describe, expect, it, vi} from "vitest";
import {
  createRateLimitCircuitBreaker,
  isCsvExportRateLimitError,
  retryCsvExportRequest,
} from "./csvExportHelpers";

// Covers H5 — CSV export retry helper fails fast on 4xx, respects Retry-After
// & circuit breaker on 429, and aborts cleanly on AbortSignal.

describe("retryCsvExportRequest", () => {
  it("fails fast without retrying 400, 401, 403, 404, and 410 errors", async () => {
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    for (const status of [400, 401, 403, 404, 410]) {
      const fn = vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error(`HTTP ${status}`), {status}),
        );
      await expect(
        retryCsvExportRequest(fn, {maxRetries: 4, sleepFn}),
      ).rejects.toMatchObject({status});
      expect(fn).toHaveBeenCalledTimes(1);
    }
    expect(sleepFn).not.toHaveBeenCalled();
  });

  it("honors Retry-After on HTTP 429 and resets circuit breaker on success", async () => {
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const breaker = createRateLimitCircuitBreaker(3);
    const fn = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("Too Many Requests"), {
          status: 429,
          headers: new Headers({"Retry-After": "5"}),
        }),
      )
      .mockResolvedValueOnce("ok");

    const result = await retryCsvExportRequest(fn, {
      maxRetries: 3,
      baseDelayMs: 1_000,
      circuitBreaker: breaker,
      sleepFn,
    });

    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(sleepFn).toHaveBeenCalledWith(5_000, undefined);
    expect(breaker.consecutiveRateLimits()).toBe(0);
    expect(breaker.isOpen()).toBe(false);
  });

  it("trips the circuit breaker after consecutive 429 responses and stops retrying", async () => {
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const breaker = createRateLimitCircuitBreaker(3);
    const err429 = Object.assign(new Error("429 Too Many Requests"), {
      status: 429,
    });
    const fn = vi.fn().mockRejectedValue(err429);

    await expect(
      retryCsvExportRequest(fn, {
        maxRetries: 5,
        baseDelayMs: 1_000,
        circuitBreaker: breaker,
        sleepFn,
      }),
    ).rejects.toBe(err429);

    // 3rd consecutive 429 opens the circuit breaker -> stops before 4th attempt
    expect(fn).toHaveBeenCalledTimes(3);
    expect(breaker.isOpen()).toBe(true);

    // Subsequent calls with the open breaker throw immediately without invoking fn
    const nextFn = vi.fn().mockResolvedValue("never");
    await expect(
      retryCsvExportRequest(nextFn, {circuitBreaker: breaker, sleepFn}),
    ).rejects.toMatchObject({status: 429});
    expect(nextFn).not.toHaveBeenCalled();
  });

  it("aborts immediately when AbortSignal is aborted", async () => {
    const ac = new AbortController();
    const fn = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("Server error"), {status: 503}),
      );
    const sleepFn = vi.fn(async (_ms: number, signal?: AbortSignal) => {
      ac.abort();
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
    });

    await expect(
      retryCsvExportRequest(fn, {maxRetries: 3, signal: ac.signal, sleepFn}),
    ).rejects.toMatchObject({name: "AbortError"});
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("detects Apollo networkError 429 rate-limit shapes", () => {
    expect(isCsvExportRateLimitError({statusCode: 429})).toBe(true);
    expect(isCsvExportRateLimitError({networkError: {statusCode: 429}})).toBe(
      true,
    );
    expect(
      isCsvExportRateLimitError({
        networkError: {result: {errors: [{message: "Rate limit exceeded"}]}},
      }),
    ).toBe(true);
    expect(isCsvExportRateLimitError({status: 404})).toBe(false);
  });
});
