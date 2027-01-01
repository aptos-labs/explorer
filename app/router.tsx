import {QueryCache, QueryClient} from "@tanstack/react-query";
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

export function createRouter() {
  const queryClient = getQueryClient();

  const router = createTanStackRouter({
    routeTree,
    context: {
      queryClient,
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
