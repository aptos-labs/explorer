import {afterEach, describe, expect, it, vi} from "vitest";
import {emitRateLimit} from "../context/rate-limit/rateLimitEvents";
import {
  isNonRetryableError,
  isNotFoundError,
  parseRetryAfterHeader,
  parseRetryAfterMs,
  ResponseErrorType,
  toResponseError,
  withResponseError,
} from "./client";

vi.mock("../context/rate-limit/rateLimitEvents", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../context/rate-limit/rateLimitEvents")
    >();
  return {
    ...actual,
    emitRateLimit: vi.fn(),
  };
});

describe("withResponseError", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("emits rate limit event on 429 status", async () => {
    const error = {status: 429, statusText: "Too Many Requests"};
    await expect(withResponseError(Promise.reject(error))).rejects.toEqual({
      type: ResponseErrorType.TOO_MANY_REQUESTS,
    });
    expect(emitRateLimit).toHaveBeenCalledTimes(1);
  });

  it("emits rate limit event on Error with 'too many requests' message", async () => {
    const error = new Error("Too Many Requests");
    await expect(withResponseError(Promise.reject(error))).rejects.toEqual({
      type: ResponseErrorType.TOO_MANY_REQUESTS,
    });
    expect(emitRateLimit).toHaveBeenCalledTimes(1);
  });

  it("does not emit on 404", async () => {
    const error = {status: 404, statusText: "Not Found"};
    await expect(withResponseError(Promise.reject(error))).rejects.toEqual({
      type: ResponseErrorType.NOT_FOUND,
    });
    expect(emitRateLimit).not.toHaveBeenCalled();
  });

  it("maps 410 Gone (pruned ledger) to NOT_FOUND", async () => {
    const error = {status: 410, statusText: "Gone"};
    await expect(withResponseError(Promise.reject(error))).rejects.toEqual({
      type: ResponseErrorType.NOT_FOUND,
      message: "Transaction has been pruned from the fullnode.",
    });
    expect(emitRateLimit).not.toHaveBeenCalled();
  });

  it("does not emit on generic errors", async () => {
    const error = new Error("Network error");
    await expect(withResponseError(Promise.reject(error))).rejects.toEqual({
      type: ResponseErrorType.UNHANDLED,
      message: "Network error",
    });
    expect(emitRateLimit).not.toHaveBeenCalled();
  });

  it("resolves successfully for non-error promises", async () => {
    const result = await withResponseError(Promise.resolve("data"));
    expect(result).toBe("data");
    expect(emitRateLimit).not.toHaveBeenCalled();
  });
});

describe("isNotFoundError", () => {
  it("matches typed NOT_FOUND errors", () => {
    expect(isNotFoundError({type: ResponseErrorType.NOT_FOUND})).toBe(true);
  });

  it("matches HTTP 404 status objects", () => {
    expect(isNotFoundError({status: 404})).toBe(true);
  });

  it("matches legacy Aptos API 404 Error messages", () => {
    expect(isNotFoundError(new Error("Aptos API error 404: missing"))).toBe(
      true,
    );
  });

  it("does not match unrelated failures", () => {
    expect(isNotFoundError({type: ResponseErrorType.UNHANDLED})).toBe(false);
    expect(isNotFoundError(new Error("Network error"))).toBe(false);
  });
});

describe("toResponseError", () => {
  it("preserves typed ResponseError values", () => {
    const err = {
      type: ResponseErrorType.TOO_MANY_REQUESTS,
      message: "slow down",
    };
    expect(toResponseError(err)).toEqual(err);
  });

  it("maps 404-shaped errors to NOT_FOUND", () => {
    expect(toResponseError(new Error("Aptos API error 404: x"))).toEqual({
      type: ResponseErrorType.NOT_FOUND,
      message: "Aptos API error 404: x",
    });
  });
});

describe("isNonRetryableError", () => {
  it("fails fast on 400, 401, 403, 404, 410, and 429 errors", () => {
    for (const status of [400, 401, 403, 404, 410, 429]) {
      expect(isNonRetryableError({status})).toBe(true);
    }
    expect(isNonRetryableError({type: ResponseErrorType.INVALID_INPUT})).toBe(
      true,
    );
    expect(isNonRetryableError({type: ResponseErrorType.NOT_FOUND})).toBe(true);
    expect(
      isNonRetryableError({type: ResponseErrorType.TOO_MANY_REQUESTS}),
    ).toBe(true);
    expect(isNonRetryableError(new Error("Request failed: HTTP 401"))).toBe(
      true,
    );
  });

  it("fails fast on TimeoutError and AbortError", () => {
    expect(
      isNonRetryableError(new DOMException("Timed out", "TimeoutError")),
    ).toBe(true);
    expect(isNonRetryableError(new DOMException("Aborted", "AbortError"))).toBe(
      true,
    );
    const namedTimeout = new Error("Batch timed out");
    namedTimeout.name = "TimeoutError";
    expect(isNonRetryableError(namedTimeout)).toBe(true);
    const namedAbort = new Error("Request aborted");
    namedAbort.name = "AbortError";
    expect(isNonRetryableError(namedAbort)).toBe(true);
  });

  it("allows retries on transient 5xx or generic network errors", () => {
    expect(isNonRetryableError({status: 503})).toBe(false);
    expect(isNonRetryableError(new Error("Network error"))).toBe(false);
    expect(isNonRetryableError(null)).toBe(false);
  });
});

describe("parseRetryAfterHeader & parseRetryAfterMs", () => {
  it("parses delta-seconds and HTTP-date headers with clamping", () => {
    expect(parseRetryAfterHeader("5")).toBe(5_000);
    expect(parseRetryAfterHeader("120")).toBe(60_000);
    const now = Date.parse("2026-12-31T00:00:00.000Z");
    expect(parseRetryAfterHeader("Thu, 31 Dec 2026 00:00:15 GMT", now)).toBe(
      15_000,
    );
    expect(parseRetryAfterHeader("invalid")).toBeUndefined();
    expect(parseRetryAfterHeader(null)).toBeUndefined();
  });

  it("extracts Retry-After from Headers, plain header maps, and retryAfterMs", () => {
    expect(
      parseRetryAfterMs({headers: new Headers({"Retry-After": "12"})}),
    ).toBe(12_000);
    expect(parseRetryAfterMs({headers: {"retry-after": "3"}})).toBe(3_000);
    expect(parseRetryAfterMs({retryAfterMs: 4500})).toBe(4500);
  });

  it("preserves retryAfterMs on 429 and status on 401/403 in withResponseError", async () => {
    await expect(
      withResponseError(
        Promise.reject({
          status: 429,
          headers: new Headers({"Retry-After": "8"}),
        }),
      ),
    ).rejects.toEqual({
      type: ResponseErrorType.TOO_MANY_REQUESTS,
      retryAfterMs: 8_000,
    });

    await expect(
      withResponseError(
        Promise.reject({status: 401, statusText: "Unauthorized"}),
      ),
    ).rejects.toEqual({
      type: ResponseErrorType.UNHANDLED,
      status: 401,
      message: "Unauthorized",
    });

    const api400 = Object.assign(
      new Error('Aptos API error 400: {"message":"Move abort 0x1"}'),
      {status: 400},
    );
    await expect(withResponseError(Promise.reject(api400))).rejects.toEqual({
      type: ResponseErrorType.INVALID_INPUT,
      message:
        'Invalid request: Aptos API error 400: {"message":"Move abort 0x1"}',
    });
  });
});
