// Covers FEAT-ROUTING-005 — QueryClient defaults, non-retryable 4xx/429 guard, Retry-After backoff, and SSR dehydration/hydration
import {type Query, QueryObserver} from "@tanstack/react-query";
import {afterEach, describe, expect, it, vi} from "vitest";
import {ResponseErrorType} from "./api/client";
import {
  createQueryClient,
  createRouter,
  dehydrateSsrQueryClient,
  getQueryRetryDelay,
  hydrateSsrQueryClient,
  isJsonSerializable,
  serializeSsrQueryClient,
  shouldDehydrateSsrQuery,
  shouldRetryQuery,
} from "./router";

vi.mock("./routeTree.gen", async () => {
  const {createRootRouteWithContext} = await import("@tanstack/react-router");
  return {
    routeTree: createRootRouteWithContext<{queryClient: unknown}>()({}),
  };
});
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
    expect(
      shouldRetryQuery(0, new DOMException("Timed out", "TimeoutError")),
    ).toBe(false);
    expect(shouldRetryQuery(0, new DOMException("Aborted", "AbortError"))).toBe(
      false,
    );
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

describe("isJsonSerializable", () => {
  it("accepts JSON primitives, plain objects, arrays, null-prototype objects, and shared DAG references", () => {
    const shared = {block_height: "42", transactions: []};
    const nullProto = Object.assign(Object.create(null), {ok: true});
    expect(isJsonSerializable(null)).toBe(true);
    expect(isJsonSerializable(undefined)).toBe(true);
    expect(isJsonSerializable("hello")).toBe(true);
    expect(isJsonSerializable(123.45)).toBe(true);
    expect(isJsonSerializable(true)).toBe(true);
    expect(isJsonSerializable({a: shared, b: shared, c: nullProto})).toBe(true);
    expect(isJsonSerializable([1, "two", {three: null}, undefined])).toBe(true);
  });

  it("rejects BigInt, non-finite numbers, functions, symbols, class instances, and circular references", () => {
    expect(isJsonSerializable(BigInt(42))).toBe(false);
    expect(isJsonSerializable({amount: BigInt(100)})).toBe(false);
    expect(isJsonSerializable(Number.NaN)).toBe(false);
    expect(isJsonSerializable(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isJsonSerializable(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isJsonSerializable(() => {})).toBe(false);
    expect(isJsonSerializable(Symbol("x"))).toBe(false);
    expect(isJsonSerializable(new Error("boom"))).toBe(false);
    expect(isJsonSerializable(Promise.resolve(1))).toBe(false);
    expect(isJsonSerializable(new Date())).toBe(false);
    expect(isJsonSerializable(new Map())).toBe(false);
    expect(isJsonSerializable(new Set())).toBe(false);

    class FakeClient {
      url = "https://example.com";
    }
    expect(isJsonSerializable(new FakeClient())).toBe(false);

    const circular: Record<string, unknown> = {name: "loop"};
    circular.self = circular;
    expect(isJsonSerializable(circular)).toBe(false);

    const circularArray: unknown[] = [];
    circularArray.push(circularArray);
    expect(isJsonSerializable(circularArray)).toBe(false);
  });
});

describe("SSR React Query dehydration and client hydration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("filters out pending, errored, fetching, and non-JSON-serializable queries", () => {
    const baseQuery = (overrides: Partial<Query>): Query =>
      ({
        queryKey: ["block", 100, true, "https://api.mainnet.aptoslabs.com/v1"],
        meta: undefined,
        state: {
          status: "success",
          fetchStatus: "idle",
          data: {block_height: "100"},
          error: null,
          fetchFailureReason: null,
          fetchMeta: null,
        },
        ...overrides,
      }) as unknown as Query;

    expect(shouldDehydrateSsrQuery(baseQuery({}))).toBe(true);
    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          state: {
            status: "success",
            fetchStatus: "idle",
            data: null,
            error: null,
            fetchFailureReason: null,
            fetchMeta: null,
          } as Query["state"],
        }),
      ),
    ).toBe(true);

    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          state: {
            status: "pending",
            fetchStatus: "fetching",
            data: undefined,
            error: null,
            fetchFailureReason: null,
            fetchMeta: null,
          } as Query["state"],
        }),
      ),
    ).toBe(false);

    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          state: {
            status: "error",
            fetchStatus: "idle",
            data: undefined,
            error: new Error("failed"),
            fetchFailureReason: null,
            fetchMeta: null,
          } as Query["state"],
        }),
      ),
    ).toBe(false);

    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          state: {
            status: "success",
            fetchStatus: "fetching",
            data: {block_height: "100"},
            error: null,
            fetchFailureReason: null,
            fetchMeta: null,
          } as Query["state"],
        }),
      ),
    ).toBe(false);

    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          state: {
            status: "success",
            fetchStatus: "idle",
            data: {block_height: "100"},
            error: new Error("stale refetch error"),
            fetchFailureReason: null,
            fetchMeta: null,
          } as Query["state"],
        }),
      ),
    ).toBe(false);

    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          state: {
            status: "success",
            fetchStatus: "idle",
            data: {amount: BigInt(1000)},
            error: null,
            fetchFailureReason: null,
            fetchMeta: null,
          } as Query["state"],
        }),
      ),
    ).toBe(false);

    expect(
      shouldDehydrateSsrQuery(
        baseQuery({
          queryKey: ["bad", new Map()],
        }),
      ),
    ).toBe(false);
  });

  it("dehydrates settled SSR queries into JSON and hydrates client QueryClient without duplicate fetches", async () => {
    const networkValue = "https://api.mainnet.aptoslabs.com/v1";
    const blockPayload = {
      block_height: "12345",
      block_hash: "0xblockhash",
      block_timestamp: "1700000000000000",
      first_version: "100",
      last_version: "105",
      transactions: [{version: "100", hash: "0xtx1"}],
    };
    const ledgerPayload = {
      chain_id: 1,
      block_height: "12345",
      ledger_version: "105",
    };

    const serverRouter = createRouter();
    const serverQueryClient = serverRouter.options.context.queryClient;

    const serverBlockFn = vi.fn(async () => blockPayload);
    const serverLedgerFn = vi.fn(async () => ledgerPayload);
    const serverBigIntFn = vi.fn(async () => ({balance: BigInt(999)}));
    const serverErrorFn = vi.fn(async () => {
      throw new Error("boom");
    });
    let resolvePending!: (value: {ok: boolean}) => void;
    const pendingPromise = new Promise<{ok: boolean}>((resolve) => {
      resolvePending = resolve;
    });

    await serverQueryClient.ensureQueryData({
      queryKey: ["block", 12345, true, networkValue],
      queryFn: serverBlockFn,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 24 * 60 * 60 * 1000,
    });
    await serverQueryClient.ensureQueryData({
      queryKey: ["ledgerInfo", networkValue],
      queryFn: serverLedgerFn,
    });
    await serverQueryClient.ensureQueryData({
      queryKey: ["bigintQuery"],
      queryFn: serverBigIntFn,
    });
    await serverQueryClient
      .fetchQuery({
        queryKey: ["failedQuery"],
        queryFn: serverErrorFn,
        retry: false,
      })
      .catch(() => {});
    // Start a pending query without awaiting it
    const pendingFetch = serverQueryClient.prefetchQuery({
      queryKey: ["pendingQuery"],
      queryFn: () => pendingPromise,
    });
    // Add a paused mutation to verify mutations are never dehydrated
    serverQueryClient.getMutationCache().build(
      serverQueryClient,
      {mutationKey: ["pausedMutation"]},
      {
        context: undefined,
        data: undefined,
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: true,
        status: "pending",
        variables: undefined,
        submittedAt: Date.now(),
      },
    );

    expect(serverBlockFn).toHaveBeenCalledTimes(1);
    expect(serverLedgerFn).toHaveBeenCalledTimes(1);

    const dehydrated = await serverRouter.options.dehydrate?.();
    expect(dehydrated?.queryClientStateJson).toBeTypeOf("string");

    // Verify strictly JSON-serializable payload with only the 2 valid settled queries
    const wireTransferred = JSON.parse(JSON.stringify(dehydrated)) as {
      queryClientStateJson: string;
    };
    const parsedState = JSON.parse(wireTransferred.queryClientStateJson);
    expect(parsedState.mutations).toEqual([]);
    expect(parsedState.queries).toHaveLength(2);
    const dehydratedKeys = parsedState.queries.map(
      (q: {queryKey: unknown}) => q.queryKey,
    );
    expect(dehydratedKeys).toContainEqual(["block", 12345, true, networkValue]);
    expect(dehydratedKeys).toContainEqual(["ledgerInfo", networkValue]);

    // Hydrate into a fresh client router's QueryClient
    const clientRouter = createRouter();
    const clientQueryClient = clientRouter.options.context.queryClient;
    expect(clientQueryClient).not.toBe(serverQueryClient);

    await clientRouter.options.hydrate?.(wireTransferred);

    // Mount subscribers mirroring useGetBlockByHeight (staleTime: Infinity, refetchOnMount: false)
    // and a default-staleTime hook (staleTime: 30s, refetchOnMount: true)
    const clientBlockFn = vi.fn(async () => blockPayload);
    const blockObserver = new QueryObserver(clientQueryClient, {
      queryKey: ["block", 12345, true, networkValue],
      queryFn: clientBlockFn,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 24 * 60 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
    });
    const unsubscribeBlock = blockObserver.subscribe(() => {});
    expect(blockObserver.getCurrentResult().data).toEqual(blockPayload);
    expect(blockObserver.getCurrentResult().isSuccess).toBe(true);

    const clientLedgerFn = vi.fn(async () => ledgerPayload);
    const ledgerObserver = new QueryObserver(clientQueryClient, {
      queryKey: ["ledgerInfo", networkValue],
      queryFn: clientLedgerFn,
    });
    const unsubscribeLedger = ledgerObserver.subscribe(() => {});
    expect(ledgerObserver.getCurrentResult().data).toEqual(ledgerPayload);
    expect(ledgerObserver.getCurrentResult().isSuccess).toBe(true);

    // ensureQueryData also hits the hydrated cache with zero refetches
    const ensuredBlock = await clientQueryClient.ensureQueryData({
      queryKey: ["block", 12345, true, networkValue],
      queryFn: clientBlockFn,
      staleTime: Number.POSITIVE_INFINITY,
    });
    expect(ensuredBlock).toEqual(blockPayload);

    await Promise.resolve();
    expect(clientBlockFn).not.toHaveBeenCalled();
    expect(clientLedgerFn).not.toHaveBeenCalled();

    unsubscribeBlock();
    unsubscribeLedger();
    resolvePending({ok: true});
    await pendingFetch;
  });

  it("omits empty cache payloads on dehydrate and safely ignores missing or malformed hydration payloads", async () => {
    const emptyServerRouter = createRouter();
    expect(
      serializeSsrQueryClient(emptyServerRouter.options.context.queryClient),
    ).toBeUndefined();
    expect(await emptyServerRouter.options.dehydrate?.()).toEqual({});

    const clientRouter = createRouter();
    const clientQueryClient = clientRouter.options.context.queryClient;

    expect(() =>
      hydrateSsrQueryClient(clientQueryClient, undefined),
    ).not.toThrow();
    expect(() =>
      hydrateSsrQueryClient(clientQueryClient, "{not valid json"),
    ).not.toThrow();
    expect(clientQueryClient.getQueryCache().getAll()).toHaveLength(0);

    // Direct DehydratedState object hydration also works
    const sourceQc = createQueryClient();
    sourceQc.setQueryData(["direct"], {ok: true});
    const dehydratedObj = dehydrateSsrQueryClient(sourceQc);
    hydrateSsrQueryClient(clientQueryClient, dehydratedObj);
    expect(clientQueryClient.getQueryData(["direct"])).toEqual({ok: true});
  });

  it("creates isolated QueryClients per SSR request and reuses a singleton on the client", () => {
    const serverRouterA = createRouter();
    const serverRouterB = createRouter();
    expect(serverRouterA.options.context.queryClient).not.toBe(
      serverRouterB.options.context.queryClient,
    );

    vi.stubGlobal("window", {});
    const browserRouterA = createRouter();
    const browserRouterB = createRouter();
    expect(browserRouterA.options.context.queryClient).toBe(
      browserRouterB.options.context.queryClient,
    );
  });
});
