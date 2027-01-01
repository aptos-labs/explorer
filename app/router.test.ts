// Covers FEAT-PERF-001 — QueryClient defaults, non-retryable 4xx/429 guard, Retry-After backoff
import {describe, expect, it, vi} from "vitest";
import {ResponseErrorType} from "./api/client";
import {
  createQueryClient,
  getQueryRetryDelay,
  shouldRetryQuery,
} from "./router";

vi.mock("./routeTree.gen", () => ({routeTree: {}}));
vi.mock("./components/NavigationPending", () => ({
  NavigationPending: () => null,
}));

describe("QueryClient retry and caching defaults", () => {
  it("disables window focus, reconnect, and background polling refetches by default", () => {
    const qc = createQueryClient();
    const defaults = qc.getDefaultOptions().queries;
    expect(defaults?.refetchOnWindowFocus).toBe(false);
    expect(defaults?.refetchOnReconnect).toBe(false);
    expect(defaults?.refetchIntervalInBackground).toBe(false);
    expect(defaults?.staleTime).toBe(30 * 1000);
    expect(defaults?.gcTime).toBe(10 * 60 * 1000);
  });

  it("never retries 400, 401, 403, 404, 410, or 429 errors", () => {
    for (const status of [400, 401, 403, 404, 410, 429]) {
      expect(shouldRetryQuery(0, {status})).toBe(false);
    }
    expect(shouldRetryQuery(0, {type: ResponseErrorType.NOT_FOUND})).toBe(
      false,
    );
    expect(shouldRetryQuery(0, {type: ResponseErrorType.INVALID_INPUT})).toBe(
      false,
    );
    expect(
      shouldRetryQuery(0, {type: ResponseErrorType.TOO_MANY_REQUESTS}),
    ).toBe(false);
  });

  it("retries transient 5xx/network errors at most once and respects Retry-After", () => {
    expect(shouldRetryQuery(0, {status: 503})).toBe(true);
    expect(shouldRetryQuery(1, {status: 503})).toBe(false);
    expect(shouldRetryQuery(0, new Error("Network error"))).toBe(true);

    expect(
      getQueryRetryDelay(0, {headers: new Headers({"Retry-After": "7"})}),
    ).toBe(7_000);
    expect(getQueryRetryDelay(0, new Error("Network error"))).toBe(1_000);
    expect(getQueryRetryDelay(1, new Error("Network error"))).toBe(2_000);
  });
});
