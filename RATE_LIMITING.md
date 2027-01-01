# Rate Limiting Implementation

## Overview

A comprehensive rate limiting system has been implemented to prevent API throttling and improve reliability. The system includes:

- **Token bucket algorithm** for proactive rate limiting
- **Request queuing** for when rate limits are hit
- **Exponential backoff** with jitter for retries
- **Per-endpoint rate limit tracking**
- **React Query integration** for automatic retry handling

## Components

### 1. Rate Limiter Utility (`src/utils/rateLimiter.ts`)

A centralized rate limiting utility that provides:

- `withRateLimit<T>(fn, endpoint, config?)` - Wraps API calls with rate limiting
- `isRateLimitError(error)` - Detects rate limit errors
- `retryWithBackoff<T>(fn, maxRetries?, baseDelayMs?)` - Retries with exponential backoff
- `getEndpointFromUrl(url)` - Extracts endpoint from URL for rate limiting

**Default Configuration:**

- 100 requests per minute per endpoint
- 3 retries with exponential backoff
- Base delay: 1 second
- Max delay: 30 seconds

### 2. React Query & Router Integration (`app/router.tsx`)

React Query and TanStack Router are configured to fail fast and avoid upstream burst amplification:

- **Non-retryable client/rate-limit errors (`isNonRetryableError`)**: `400` (`INVALID_INPUT`), `401`, `403`, `404` (`NOT_FOUND`), `410` (pruned), and `429` (`TOO_MANY_REQUESTS`) fail fast with **zero retries** so rate-limit storms are never amplified.
- **Transient 5xx / network errors**: Retry at most once, honoring the response's `Retry-After` header (`parseRetryAfterMs`, clamped to 60 s) or falling back to linear backoff (1–5 s).
- **Focus / reconnect / background polling**: `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, and `refetchIntervalInBackground: false` globally prevent tab-switch, wake-from-sleep, and hidden-tab polling storms.
- **No hover preload storms**: `defaultPreload: false` prevents pointer hover across dense transaction/account tables from firing bursts of upstream prefetches; route loaders still prefetch non-blockingly on actual navigation.
- **Lazy, bounded & batched lookups**: `UserTransactionsTable` (`/transactions?type=user` and `/account/$address/transactions`) batches page hydration into a single Indexer GraphQL query (`useGetUserTransactionSummaries`) instead of firing 20–25 parallel per-row `GET /v1/transactions/by_version/{version}` REST calls (falling back individually only for edge-case or non-GraphQL rows), and `transactionQueryOptions` caps in-flight `getTransaction` REST calls at 6 via an `AbortSignal`-aware FIFO queue (`app/api/transactionConcurrency.ts`); Panora (`useGetCoinList`) loads lazily on search interaction and enforces a 5-minute 429 cooldown (and `VerifiedCell` checks Panora's loaded mapping before firing `paired_coin` RPCs); CoinGecko (`useGetPrice` and `useGetCoinMarketData`) share a `localStorage` 429 cooldown and per-coin `localStorage` caches with stale fallback; ANS reverse lookups (`useGetNameFromAddress`) micro-batch concurrent addresses into a single `BatchAnsNames` GraphQL query with network-namespaced positive caching and transient-error protection (429/5xx never negative-cache `null`); `useAccountHasConfidentialStores` caps in-flight `/v1/view` calls at 5; `getBatchUserStakes` caps `get_stake` concurrency at 6 and propagates 429/5xx errors; `AccountAllTransactions` CSV export fails fast on 4xx, uses bounded concurrency (4), honors `Retry-After` with a 3-strike 429 circuit breaker, and aborts on unmount; and `AptosConfig` disables SDK `archivalFallback` (`archivalFallback: false`) so fullnode 410s seed `prunedWatermarkCache` directly without an intermediate credentialed archive 401.
- **No blind `retry: 1` overrides & SSR React Query hydration**: External/RPC hooks inherit `shouldRetryQuery` from `app/router.tsx` with HTTP `status` preserved on thrown errors so 403/429 fail fast. TanStack Router's `dehydrate` / `hydrate` hooks in `app/router.tsx` serialize settled, strictly JSON-serializable server `QueryClient` entries (`shouldDehydrateSsrQuery`) into the client `QueryClient` so awaited SSR loaders (such as `/block/:height/:tab`) never refetch a second time on hydration, while fire-and-forget account/transaction route prefetchers stay guarded to no-op during SSR (`typeof window === "undefined"`) to avoid blocking SSR waterfalls.
- **Tab-aware portfolio & DAA gating + external metadata bounds**: `BalanceCard` caps `useGetAccountNonZeroCoins` to 1 GraphQL page on non-`coins` tabs (seeding the full cache automatically when `<100` rows, reusing page 1 when expanding on `/coins`, and marking truncated totals with `+`); `useGetAddressFromName` is disabled for non-`.apt` inputs; `useIsDaaAccount` waits for layout probes and skips the Indexer GraphQL DAA probe when `sequence_number === "0"` or a stateless account has no sent transactions; `Token/Tabs/OverviewTab` caches external `token_uri` metadata in React Query (`10 min` `staleTime`, `retry: false`) with an 8 s abort timeout and skips the `<img>` fallback on 4xx/5xx; and all query keys use serializable `networkValue`/`networkKey` identifiers (with `blocksQueryOptions` capped at 6 concurrent fetches).

### 3. Error Handling (`app/api/client.ts` & `app/api/index.ts`)

`withResponseError` detects HTTP `429` (emitting `emitRateLimit()` and preserving `Retry-After` as `retryAfterMs`), maps `404`/`410` to `ResponseErrorType.NOT_FOUND`, `400` to `ResponseErrorType.INVALID_INPUT` (preserving error details when `statusText` is absent), and preserves `401`/`403` statuses so `isNonRetryableError` fails fast without retrying. `view()` in `app/api/index.ts` wraps `client.view(...)` with `app/api/client.ts`'s `withResponseError` so all `/v1/view` callers receive normalized `ResponseError` values.

## Usage

### Basic Usage with Rate Limiting

For high-volume operations, wrap API calls with `withRateLimit`:

```typescript
import {withRateLimit, getEndpointFromUrl} from "../utils/rateLimiter";

// Extract endpoint from client URL
const endpoint = getEndpointFromUrl(client.nodeUrl);

// Wrap API call with rate limiting
const result = await withRateLimit(
  () => client.getTransactions({start: 0, limit: 100}),
  endpoint,
  {
    maxRequests: 50, // Custom limit for this endpoint
    windowMs: 60000, // Per minute
  },
);
```

### React Query Automatic Retry

React Query automatically handles rate limit retries for all queries:

```typescript
const {data, error} = useQuery({
  queryKey: ["transactions", networkValue],
  queryFn: () => getTransactions({limit: 100}, aptosClient),
  // Rate limit retries are handled automatically
});
```

### Manual Retry with Backoff

For non-React Query scenarios:

```typescript
import {retryWithBackoff, isRateLimitError} from "../utils/rateLimiter";

try {
  const result = await retryWithBackoff(
    () => someApiCall(),
    3, // max retries
    1000, // base delay (1 second)
  );
} catch (error) {
  if (isRateLimitError(error)) {
    // Handle rate limit error
  }
}
```

## Configuration

### Per-Endpoint Rate Limits

Different endpoints can have different rate limits:

```typescript
const result = await withRateLimit(
  () => apiCall(),
  "api.mainnet.aptoslabs.com",
  {
    maxRequests: 200, // Higher limit for mainnet
    windowMs: 60000,
    maxRetries: 5,
    baseDelayMs: 500,
    maxDelayMs: 10000,
  },
);
```

### Global Rate Limit Configuration

To change default rate limits, modify `DEFAULT_CONFIG` in `src/utils/rateLimiter.ts`:

```typescript
const DEFAULT_CONFIG: RateLimitConfig = {
  maxRequests: 100, // Change default
  windowMs: 60000,
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
};
```

## How It Works

### Token Bucket Algorithm

1. Each endpoint has a "bucket" of tokens (default: 100)
2. Tokens refill over time (100 per minute)
3. Each request consumes 1 token
4. If no tokens available, request is queued

### Request Queuing

When rate limits are hit:

1. Request is added to a queue
2. Queue processor waits for tokens to refill
3. Requests are processed in order
4. Rate-limited requests are automatically retried with backoff

### Exponential Backoff

Retry delays increase exponentially:

- Attempt 1: ~1 second
- Attempt 2: ~2 seconds
- Attempt 3: ~4 seconds
- Max: 30 seconds

Jitter (±20%) prevents synchronized retries.

## Benefits

1. **Prevents API Throttling**: Proactive rate limiting prevents hitting limits
2. **Automatic Retry**: Failed requests due to rate limits are automatically retried
3. **Better UX**: Users don't see errors, requests are queued and retried
4. **Per-Endpoint Tracking**: Different endpoints can have different limits
5. **Configurable**: Easy to adjust limits per endpoint or globally

## Migration Notes

### Existing Code

Existing code continues to work without changes. React Query automatically handles rate limit retries.

### CSV Export (`AccountAllTransactions.tsx`)

The CSV export already has custom retry logic. This can be simplified to use the centralized rate limiter:

```typescript
// Before (custom retry logic)
const retryWithBackoff = async (fn, maxRetries = 3) => {
  // ... custom implementation
};

// After (use centralized utility)
import {retryWithBackoff} from "../../utils/rateLimiter";
```

## Future Enhancements

1. **Rate Limit Detection from Headers**: Parse `Retry-After` headers from 429 responses
2. **Adaptive Rate Limiting**: Adjust limits based on server responses
3. **Priority Queues**: Prioritize certain requests (e.g., user-initiated vs background)
4. **Metrics**: Track rate limit hits and retry success rates
5. **Visual Feedback**: Show users when requests are queued due to rate limits

## Testing

To test rate limiting:

1. Make many rapid API calls
2. Observe requests being queued
3. Check console for rate limit warnings
4. Verify requests eventually succeed after retries

## Monitoring

Rate limit events are logged to console in development:

- Rate limit hits: `"Rate limit hit, retrying in Xms (attempt Y/Z)"`
- Queue processing errors: `"Rate limiter queue processing error: ..."`

In production, consider integrating with error tracking (e.g., Sentry) to monitor rate limit frequency.
