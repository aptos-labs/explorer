import {
  type DehydratedState,
  dehydrate,
  hydrate,
  type Query,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import {createRouter as createTanStackRouter} from "@tanstack/react-router";
import {isNonRetryableError, parseRetryAfterMs} from "./api/client";
import {NavigationPending} from "./components/NavigationPending";
import {
  emitRateLimit,
  isRateLimitLike,
} from "./context/rate-limit/rateLimitEvents";
import {routeTree} from "./routeTree.gen";

/** Fail fast on 4xx/429/pruned responses; retry transient network/5xx errors once. */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (isNonRetryableError(error)) {
    return false;
  }
  return failureCount < 1;
}

/** Respect server `Retry-After` when present; otherwise bounded linear backoff. */
export function getQueryRetryDelay(
  attemptIndex: number,
  error?: unknown,
): number {
  const retryAfterMs = parseRetryAfterMs(error);
  if (retryAfterMs !== undefined) {
    return retryAfterMs;
  }
  return Math.min(1000 * (attemptIndex + 1), 5000);
}

/**
 * Verify a value is strictly JSON-serializable before embedding it in SSR
 * hydration scripts. Rejects BigInt, functions, symbols, non-finite numbers,
 * non-plain objects (Errors, Promises, Maps, Sets, Dates, SDK clients), and
 * circular references while allowing shared non-cyclic DAG references.
 */
export function isJsonSerializable(
  value: unknown,
  ancestors: WeakSet<object> = new WeakSet(),
): boolean {
  if (value === null || value === undefined) {
    return true;
  }

  switch (typeof value) {
    case "string":
    case "boolean":
      return true;
    case "number":
      return Number.isFinite(value);
    case "bigint":
    case "function":
    case "symbol":
      return false;
    case "object": {
      if (ancestors.has(value)) {
        return false;
      }

      if (Array.isArray(value)) {
        ancestors.add(value);
        try {
          for (let i = 0; i < value.length; i++) {
            if (!isJsonSerializable(value[i], ancestors)) {
              return false;
            }
          }
          return true;
        } finally {
          ancestors.delete(value);
        }
      }

      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        return false;
      }

      ancestors.add(value);
      try {
        for (const val of Object.values(value)) {
          if (!isJsonSerializable(val, ancestors)) {
            return false;
          }
        }
        return true;
      } finally {
        ancestors.delete(value);
      }
    }
    default:
      return false;
  }
}

/**
 * Dehydrate only settled, error-free, strictly JSON-serializable queries from
 * the server QueryClient so SSR serialization never fails on BigInts, Error
 * objects, SDK instances, or pending promises.
 */
export function shouldDehydrateSsrQuery(query: Query): boolean {
  if (query.state.status !== "success") {
    return false;
  }
  if (query.state.fetchStatus !== "idle") {
    return false;
  }
  if (query.state.error !== null || query.state.fetchFailureReason !== null) {
    return false;
  }
  return (
    isJsonSerializable(query.queryKey) &&
    isJsonSerializable(query.state.data) &&
    isJsonSerializable(query.state.fetchMeta) &&
    isJsonSerializable(query.meta)
  );
}

export function dehydrateSsrQueryClient(
  queryClient: QueryClient,
): DehydratedState {
  return dehydrate(queryClient, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: shouldDehydrateSsrQuery,
  });
}

export function serializeSsrQueryClient(
  queryClient: QueryClient,
): string | undefined {
  const dehydrated = dehydrateSsrQueryClient(queryClient);
  if (dehydrated.queries.length === 0) {
    return undefined;
  }
  try {
    return JSON.stringify(dehydrated);
  } catch {
    return undefined;
  }
}

export function hydrateSsrQueryClient(
  queryClient: QueryClient,
  dehydratedState: DehydratedState | string | undefined,
): void {
  if (!dehydratedState) {
    return;
  }
  if (typeof dehydratedState === "string") {
    try {
      const parsed = JSON.parse(dehydratedState) as DehydratedState;
      if (parsed && typeof parsed === "object") {
        hydrate(queryClient, parsed);
      }
    } catch {
      // Ignore malformed SSR hydration payloads; client will fetch normally.
    }
    return;
  }
  hydrate(queryClient, dehydratedState);
}

// Create a new QueryClient for each request (SSR safety)
export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (typeof window !== "undefined" && isRateLimitLike(error)) {
          emitRateLimit();
        }
      },
    }),
    defaultOptions: {
      queries: {
        // Default staleTime: 30 seconds for dynamic data
        staleTime: 30 * 1000,
        // Default gcTime (formerly cacheTime): 10 minutes
        gcTime: 10 * 60 * 1000,
        // Prevent tab-switch, reconnect, and background-tab refetch storms.
        // Live views opt into explicit polling via `refetchInterval`.
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        refetchIntervalInBackground: false,
        // Custom retry logic
        retry: shouldRetryQuery,
        // Respect Retry-After or bounded backoff for transient errors
        retryDelay: getQueryRetryDelay,
        // Don't refetch on mount if data is fresh
        refetchOnMount: true,
      },
    },
  });
}

// Global QueryClient for client-side (singleton pattern)
let clientQueryClient: QueryClient | undefined;

function getQueryClient() {
  if (typeof window === "undefined") {
    // Server: always create a new QueryClient
    return createQueryClient();
  }
  // Browser: use singleton pattern
  if (!clientQueryClient) {
    clientQueryClient = createQueryClient();
  }
  return clientQueryClient;
}

export interface DehydratedRouterData {
  queryClientStateJson?: string;
}

export function createRouter() {
  const queryClient = getQueryClient();

  const router = createTanStackRouter({
    routeTree,
    context: {
      queryClient,
    },
    dehydrate: (): DehydratedRouterData => {
      const queryClientStateJson = serializeSsrQueryClient(queryClient);
      return queryClientStateJson ? {queryClientStateJson} : {};
    },
    hydrate: (dehydrated) => {
      hydrateSsrQueryClient(queryClient, dehydrated?.queryClientStateJson);
    },
    // Disable pointer-hover preloading: hovering across dense transaction/account
    // tables fires bursts of upstream RPC & GraphQL prefetches (and 404 probes).
    // Route loaders still prefetch non-blockingly on actual navigation.
    defaultPreload: false,
    scrollRestoration: true,
    // Show pending component during navigation
    defaultPendingComponent: NavigationPending,
    // Minimum time to show pending component to avoid flicker
    defaultPendingMinMs: 200,
    // Wait before showing pending component for fast navigations
    defaultPendingMs: 100,
  });

  return router;
}

// Export getRouter for TanStack Start compatibility
export function getRouter() {
  return createRouter();
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createRouter>;
  }
}
