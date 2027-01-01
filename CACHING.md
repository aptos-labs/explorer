# Caching & Refresh Reference

A centralized reference for every cache duration, polling interval, and localStorage TTL in the Aptos Explorer. Keep this doc updated when adding or changing cache configurations.

---

## Global Defaults

Defined in `app/router.tsx` via `QueryClient.defaultOptions.queries`:

| Setting | Value | Notes |
|---|---|---|
| `staleTime` | 30 s | Data considered fresh for 30 seconds |
| `gcTime` | 10 min | Unused cache entries garbage-collected after 10 minutes |
| `refetchOnWindowFocus` | `false` | Prevents tab-switch refetch storms; live views use `refetchInterval` |
| `refetchOnReconnect` | `false` | Prevents reconnect burst refetches when waking from sleep |
| `refetchIntervalInBackground` | `false` | Pauses all `refetchInterval` polling while the browser tab is hidden |
| `refetchOnMount` | `true` | Re-fetches stale queries when a component mounts |
| `retry` | 1 attempt (transient only) | Fails fast on `400`, `401`, `403`, `404`, `410`, `429` (`isNonRetryableError`) |
| `retryDelay` | `Retry-After` or 1–5 s | Honors `Retry-After` header when present; else `Math.min(1000 * (attemptIndex + 1), 5000)` |

Router navigation preloading (`defaultPreload` in `app/router.tsx`) is set to `false` so hovering across dense transaction/account tables does not trigger bursts of upstream RPC/GraphQL prefetches; route loaders still prefetch non-blockingly on actual navigation.

**SSR dehydration & client hydration (`app/router.tsx`)**: TanStack Router's built-in `dehydrate` / `hydrate` hooks serialize settled, error-free, strictly JSON-serializable server `QueryClient` entries (`shouldDehydrateSsrQuery`, rejecting pending promises, errors, `BigInt`, class instances, and circular references; mutations excluded) and hydrate them directly into the client `QueryClient` before initial render. Routes whose loaders await `ensureQueryData` (such as `/block/:height/:tab`) render with hydrated data on mount without firing a duplicate upstream fetch. Routes with no server-fetched queries omit the hydration payload.

Hooks marked **global default** in the tables below inherit these values. Hooks that explicitly set `staleTime` or `gcTime` override only those fields — all other settings still fall through to these defaults unless also overridden.

---

## React Query Cache Times

### Shared Query Options (`app/api/queries.ts`)

Used by route loaders **and** components. When a route loader pre-fetches data, these staleTime values determine whether the component re-fetches on mount.

| Query factory | staleTime | gcTime | Notes |
|---|---|---|---|
| `transactionsQueryOptions` | 10 s | *global default* | Latest 25 transactions (scoped by `networkKey`) |
| `ledgerInfoQueryOptions` | 1 s (configurable param) | *global default* | Caller can pass custom `staleTime` |
| `blocksQueryOptions` | 5 s | *global default* | Recent 20 blocks (scoped by `networkKey`, bounded to 6 concurrent fetches) |
| `transactionQueryOptions` | `Infinity` (5 s pending) | 24 h | Immutable once committed (`refetchOnMount: false`); pending txns refresh after 5 s; capped at 6 concurrent `getTransaction` REST calls (`AbortSignal`-aware) |
| `blockQueryOptions` | `Infinity` | 24 h | Immutable finalized block (`refetchOnMount: false`) |
| `accountInfoQueryOptions` | 30 s | *global default* | Account info |
| `accountResourceQueryOptions` | 5 min (`Infinity` if `ledgerVersion`) | 1 h (24 h if versioned) | Single resource; used for account-page layout probes |
| `accountResourcesQueryOptions` | 5 min | 1 h | Full resource list — fetched lazily only on the `resources` tab |
| `aptBalanceQueryOptions` | *global default* | *global default* | `retry: false`; skipped when address is empty |
| `accountModulesQueryOptions` | 1 min | *global default* | Modules change less frequently (scoped by `networkKey`) |
| `accountTransactionsQueryOptions` | 10 s | *global default* | Account transaction list (scoped by `networkKey`) |

Block detail route loaders (`/block/$height/$tab` via `loadBlockPageData`) await `queryClient.ensureQueryData(blockQueryOptions(...))` so the SSR response dehydrates the finalized block (`staleTime: Infinity`, `refetchOnMount: false`) straight into the client `QueryClient` with zero duplicate fetch on hydration (skipping invalid heights and SSR `network=local`). Account and transaction **detail** route loaders call `prefetchAccountPageData` / `prefetchTransactionPageData` and return without awaiting (guarded to no-op during SSR so account/txn routes do not introduce blocking SSR waterfalls). Account prefetches are **tab-aware**: layout probes (`accountResourceQueryOptions` × 4) + `aptBalance` always prefetch; `accountTxnCount`/`accountTxnVersions` only prefetch on the `transactions` tab; `accountResourcesQueryOptions` only prefetches (after layout settles) on the `resources` tab; `/modules/*` routes pass `tab: "modules"`.

### Ledger & TPS

| Hook | File | staleTime | gcTime | refetchInterval | Overrides | Notes |
|---|---|---|---|---|---|---|
| `useGetTPS` | `useGetTPS.ts` | 30 s | 60 s | 30 s | `refetchOnWindowFocus: false`, `refetchIntervalInBackground: false` | Live polling (pauses in background tabs) |
| `useGetPeakTPS` | `useGetTPS.ts` | — | — | — | — | Delegates to `useGetAnalyticsData` |
| `useGetTPSByBlockHeight` | `useGetTPSByBlockHeight.ts` | — | 5 min | — | `enabled: currentBlockHeight >= 600`, `gcTime: 5 min` | Delegates to `useGetBlockByHeight`; gated until `ledgerInfo` height is available; ephemeral TPS heights expire after 5 min |

### Blocks

| Hook | File | staleTime | gcTime | refetchInterval | Overrides | Notes |
|---|---|---|---|---|---|---|
| `useGetBlockByHeight` | `useGetBlock.ts` | `Infinity` | 24 h (configurable) | — | `refetchOnMount: false`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false` | Finalized blocks are immutable (no polling) |
| `useGetBlockByVersion` | `useGetBlock.ts` | `Infinity` | 24 h | — | `refetchOnMount: false`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false` | Finalized blocks are immutable; metadata-only callers (`TransactionBlockRow`) pass `withTransactions: false` |
| `useGetMostRecentBlocks` (ledger) | `useGetMostRecentBlocks.ts` | 60 s | 5 min | — | `refetchOnWindowFocus: false` | Shares `["ledgerInfo", networkValue]` query key |
| `useGetMostRecentBlocks` (blocks) | `useGetMostRecentBlocks.ts` | 60 s | 10 min | — | `refetchOnWindowFocus: false` | REST `getBlockByHeight` batch; reads/populates individual `["block", height, false, networkValue]` cache entries so overlapping ranges only fetch missing heights |

### Transactions

| Hook | File | staleTime | gcTime | Overrides | Notes |
|---|---|---|---|---|---|
| `useGetTransaction` | `useGetTransaction.ts` | `Infinity` (5 s pending) | 24 h | `refetchOnMount: false`, `refetchOnWindowFocus: false` | Immutable once committed; shares `transactionQueryOptions` with route loader (concurrency capped at 6 with `AbortSignal` cancellation) |
| `useGetUserTransactionSummaries` | `useGetUserTransactionSummaries.ts` | `Infinity` | 24 h | `refetchOnMount: false`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, optional `enabled` | Single batched Indexer GraphQL query hydrating `UserTransactionsTable` rows (`user_transactions`, `block_metadata_transactions`, `signatures`, gas + chunked transfer `fungible_asset_activities`); omits edge-case/saturated versions for per-row REST fallback |
| `useTransactionBalanceChanges` | `Transaction/utils.tsx` | `Infinity` | 24 h | `refetchOnWindowFocus: false`, `refetchOnReconnect: false` | Immutable per committed transaction version |
| `useGetUserTransactionVersions` | `useGetUserTransactionVersions.ts` | 15 s | *global default* | `refetchOnWindowFocus: false`, optional `enabled` | Page 1 runs a single top query without an anchor query |
| `useGetAccountTransactions` | `useGetAccountTransactions.ts` | 30 s | 5 min | — | Dynamic list |

### Accounts

| Hook | File | staleTime | gcTime | Overrides | Notes |
|---|---|---|---|---|---|
| `useGetAccount` | `useGetAccount.ts` | 5 min | 1 h | `retry: false` | Semi-static account data |
| `useGetAccountResources` | `useGetAccountResources.ts` | 5 min | 1 h | `retry: false`, lazy on `resources` tab | Fetched only when the `resources` tab is active |
| `useGetAccountResource` | `useGetAccountResource.ts` | 5 min (`Infinity` if `ledgerVersion`) | 1 h (24 h if versioned) | `refetchOnWindowFocus: false` | Key delegation target for many hooks |
| `useGetAccountModules` | `useGetAccountModules.ts` | 5 min (`Infinity` if `ledgerVersion`) | 1 h (24 h if versioned) | `refetchOnWindowFocus: false` | Module code |
| `useGetAccountModule` | `useGetAccountModule.ts` | 5 min (`Infinity` if `ledgerVersion`) | 1 h (24 h if versioned) | `refetchOnWindowFocus: false` | Single module |
| `useGetUserTransactionFunctionInfo` | `useUserTransactionFunctionInfo.ts` | 30 min | 24 h | `refetchOnWindowFocus: false`, optional `enabled` | Skipped while layout is pending, for Objects/Tokens/Multisigs, when `sequence_number === "0"`, and for stateless accounts without sent transactions |
| `useGetAccountAPTBalance` | `useGetAccountAPTBalance.ts` | *global default* | *global default* | `retry: false`, `enabled: !!address` | APT balance |
| `useGetProfile` | `useGetProfile.ts` | 10 min | 1 h | `retry: false`, `refetchOnWindowFocus: false` | aptid.xyz profile data (isolated `aptidProfile` query key) |

**Hooks delegating to `useGetAccountResource`** (inherit its 5 min / 1 h / no-refocus config):
- `useGetValidatorSet` — `0x1::stake::ValidatorSet`
- `useGetEpochTime` — `0x1::reconfiguration::Configuration` + `0x1::block::BlockResource`
- `useGetCoinMetadata` — coin info for a given coin type
- `useGetAccountPackages` — `0x1::code::PackageRegistry`

### Coins & Fungible Assets

| Hook | File | staleTime | gcTime | Overrides | Notes |
|---|---|---|---|---|---|
| `useGetCoinList` | `useGetCoinList.ts` | 1 h (1 min degraded) | 24 h | `refetchOnWindowFocus: false`, `refetchOnMount: false`, `retry: false`, optional `enabled` | 30 min localStorage cache + 5 min 429 cooldown; lazy in search bars |
| `useGetCoinMarketData` | `useGetCoinMarketData.ts` | 30 min | 6 h | `refetchOnWindowFocus: false`, `refetchOnMount: false` | 20 min per-coin `localStorage` cache + shared CoinGecko 429 cooldown with `useGetPrice`; breaks immediately on 429 with stale fallback |
| `useGetAccountCoins` | `useGetAccountCoins.ts` | 10 min | 1 h | `refetchOnWindowFocus: false`, `refetchOnMount: false` | FA balances |
| `useGetAccountNonZeroCoins` | `useGetAccountCoins.ts` | 10 min | 1 h | `refetchOnWindowFocus: false`, `refetchOnMount: false`, optional `enabled` / `maxPages` | Shared by `BalanceCard` (`maxPages: 1` on non-`coins` tabs; seeds full cache when `<100` rows) and `CoinsTab` (`maxPages: 5`, reuses cached page 1 when expanding) |
| `useGetAccountCoinCount` | `useGetAccountCoins.ts` | 10 min | 1 h | `refetchOnWindowFocus: false`, `refetchOnMount: false`, optional `enabled` | Coin count |
| `useGetAllAccountCoins` | `useGetAccountCoins.ts` | 10 min | 1 h | `refetchOnWindowFocus: false`, `refetchOnMount: false`, optional `enabled` | Loaded lazily on `CoinsTab` only when "Show 0 balance" is enabled |
| `useAccountHasConfidentialStores` | `useAccountHasConfidentialStores.ts` | 5 min | 30 min | `refetchOnWindowFocus: false`, `refetchOnReconnect: false` | Scoped to coins matching the active verification filter; capped at 5 concurrent `/v1/view` calls |
| `useGetFaMetadata` | `useGetFaMetadata.ts` | 15 min | 1 h | `refetchOnWindowFocus: false` | Via `useViewFunction` with overrides |
| `useGetCoinSupplyLimit` | `useGetCoinSupplyLimit.ts` | *global default* | *global default* | `refetchOnWindowFocus: false` | Via `useViewFunction` |
| `useGetFASupply` | `useGetFaSupply.ts` | *global default* | *global default* | `refetchOnWindowFocus: false` | Via `useViewFunction` |
| `useGetCoinPairedFa` | `useGetCoinPairedFa.ts` | `Infinity` | 24 h | `refetchOnWindowFocus: false` | Immutable Coin ↔ FA pairing |
| `useGetFaPairedCoin` | `useGetFaPairedCoin.ts` | `Infinity` | 24 h | `refetchOnWindowFocus: false`, `refetchOnMount: false`, optional `enabled` | Immutable FA ↔ Coin pairing; skipped by `VerifiedCell` for already-verified/native/banned FAs |
| `useGetStakingRewardsRate` | `useGetStakingRewardsRate.ts` | *global default* | *global default* | `refetchOnWindowFocus: false` | Via `useViewFunction` |
| `useGetPrice` | `useGetPrice.ts` | 5 min | 30 min | `refetchOnWindowFocus: false`, `refetchOnMount: false`, optional `enabled` | 5 min localStorage cache + 5 min 429 cooldown + stale fallback |
| `useGetCoinActivities` / `Cursor` | `useGetCoinActivities.ts` | 30 s | 5 min | `refetchOnWindowFocus: false` | `useGetFirstCoinActivity` uses `Infinity` / 24 h (immutable) |
| `useGetCoinHolders` | `useGetCoinHolders.ts` | 2 min | 15 min | `refetchOnWindowFocus: false` | Top holders list |

### ANS (Aptos Name Service)

| Hook | File | staleTime | gcTime | localStorage TTL | Notes |
|---|---|---|---|---|---|
| `useGetNameFromAddress` | `useGetANS.ts` | 30 min | 1 h | 30 min hit / 5 min miss | Micro-batched (25 ms, max 50 addrs) `BatchAnsNames` GraphQL query (`distinct_on`) + negative miss caching |
| `useGetAddressFromName` | `useGetANS.ts` | 30 min | 1 h | — | Name → address (`enabled: normalizedName.endsWith(".apt")`) |

**Constant**: `TTL = 30 * 60 * 1000` (30 min) in `useGetANS.ts`

### Validators

| Hook | File | staleTime | gcTime | Notes |
|---|---|---|---|---|
| `useGetValidatorsRawData` (internal) | `useGetValidators.ts` | 5 min | 30 min | Raw validator stats from GCS |
| `useGetValidators` | `useGetValidators.ts` | — | — | Composition hook: combines `useGetValidatorSet` + raw data via `useMemo` |
| `useGetValidatorSet` | `useGetValidatorSet.ts` | — | — | Delegates to `useGetAccountResource` (5 min / 1 h) |
| `useGetValidatorSetGeoData` | `useGetValidatorsGeoData.ts` | — | — | Delegates to `useGetValidators` |

**Constants** in `useGetValidators.ts`:
- `VALIDATOR_STATS_STALE_TIME = 5 * 60 * 1000` (5 min)
- `VALIDATOR_STATS_GC_TIME = 30 * 60 * 1000` (30 min)

### Analytics

| Hook | File | staleTime | gcTime | Overrides | Notes |
|---|---|---|---|---|---|
| `useGetAnalyticsData` | `useGetAnalyticsData.ts` | 10 min | 1 h | `refetchOnWindowFocus: false`, `refetchOnMount: false` | GCS JSON (inherits global `shouldRetryQuery`) |
| `useGetFullnodeCount` | `useGetFullnodeCount.ts` | — | — | — | Delegates to `useGetAnalyticsData` |
| `useGetAccountTransactionHeatmap` | `useGetAccountTransactionHeatmap.ts` | 10 min | 1 h | `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, `refetchOnMount: false` | Lazy-loaded on Account Analytics tab only (never prefetched in route loaders); single batched keyset indexer query (2 aliased pages of 100 per batch, capped at 1,000 txns with per-batch 10 s timeout and 8 s follow-up budget) shared across Transaction Heatmap, Top Modules / dApps, Top Counterparties, and Gas & Activity sub-tabs |

**Constants** in `useGetAnalyticsData.ts`:
- `ANALYTICS_DATA_STALE_TIME = 10 * 60 * 1000` (10 min)
- `ANALYTICS_DATA_GC_TIME = 60 * 60 * 1000` (1 h)

**Constants** in `useGetAccountTransactionHeatmap.ts`:
- `HEATMAP_STALE_TIME = 10 * 60 * 1000` (10 min)
- `HEATMAP_GC_TIME = 60 * 60 * 1000` (1 h)

### Table Items (Indexer)

| Hook | File | staleTime | gcTime | Notes |
|---|---|---|---|---|
| `useGetTableItemsData` | `useGetTableItemData.ts` | `Infinity` | 24 h | Immutable table data — never re-fetched |
| `useGetTableItemsMetadata` | `useGetTableItemData.ts` | `Infinity` | 24 h | Immutable table metadata — never re-fetched (sorts a copy of `handles` for key stability) |

### Tokens & NFTs

| Hook / Query | File | staleTime | gcTime | Overrides | Notes |
|---|---|---|---|---|---|
| `tokenMetadataImage` (`useQuery`) | `Token/Tabs/OverviewTab.tsx` | 10 min | 30 min | `retry: false`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false` | External `token_uri` JSON/image resolution with 8 s `AbortController` timeout; skips `<img>` fallback on 4xx/5xx or timeout |

All other token hooks use **global defaults** (30 s stale, 10 min gc) with no overrides:

| Hook | File |
|---|---|
| `useGetAccountTokens` | `useGetAccountTokens.ts` |
| `useGetAccountTokensCount` | `useGetAccountTokens.ts` |
| `useGetTokenData` | `useGetAccountTokens.ts` |
| `useGetTokenOwners` | `useGetAccountTokens.ts` |
| `useGetTokenActivities` | `useGetAccountTokens.ts` |
| `useGetTokenActivitiesCount` | `useGetAccountTokens.ts` |

### Delegations

Only one delegation hook has explicit cache config. The rest use **global defaults**:

| Hook | File | staleTime | gcTime | Notes |
|---|---|---|---|---|
| `useGetDelegatedStakingPoolList` | `delegations/useGetDelegatedStakingPoolList.ts` | 5 min | *global default* | Staking pool list |

**Hooks using global defaults**: `useGetDelegatedStakeOperationActivities`, `useGetDelegatedStaking`, `useGetDelegationNodeCommissionChange`, `useGetDelegationNodeInfo` (2 queries), `useGetDelegatorStakeInfo`, `useGetNumberOfDelegators`

### Indexer Transaction Queries

All indexer transaction hooks use **global defaults** with no overrides:

| Hook | File |
|---|---|
| `useGetAccountAllTransactionCount` | `useGetAccountAllTransactions.ts` |
| `useGetAccountAllTransactionVersions` | `useGetAccountAllTransactions.ts` |
| `useGetAllAccountTransactionVersions` | `useGetAccountAllTransactions.ts` |
| `useGetAccountTransactionsByFunctionCount` | `useGetAccountAllTransactions.ts` |
| `useGetAccountTransactionVersionsByFunction` | `useGetAccountAllTransactions.ts` |
| `useGetUserTransactionVersions` | `useGetUserTransactionVersions.ts` |
| `useGetUserTransactionsByFunctionCount` | `useGetUserTransactionVersions.ts` |
| `useGetUserTransactionVersionsByFunction` | `useGetUserTransactionVersions.ts` |

### View Functions

| Hook | File | staleTime | gcTime | Overrides | Notes |
|---|---|---|---|---|---|
| `useViewFunction` | `useViewFunction.ts` | configurable | configurable | `refetchOnWindowFocus: false` (always) | Generic; callers pass `staleTime` / `gcTime` / `enabled` via options |

---

## localStorage Cache

### Cache Manager (`app/utils/cacheManager.ts`)

| Constant | Value | Purpose |
|---|---|---|
| `CACHE_PREFIX` | `"aptos_explorer_cache_"` | Key prefix for all cached items |
| `MAX_CACHE_SIZE` | 5 MB | Total storage budget |
| `CACHE_VERSION` | `"1.0"` | Invalidates cache on version bump |

**Exported functions**:
- `setLocalStorageWithExpiry(key, value, ttl)` — store with TTL
- `getLocalStorageWithExpiry(key)` — retrieve; returns `null` if expired
- `removeLocalStorageItem(key)` — manual removal
- `clearCache()` — wipe all prefixed entries
- `getCacheStats()` — size and item count

**Internal helpers** (not exported):
- `cleanupExpiredItems()` — runs automatically on quota exceeded
- `evictOldestItems(targetSize)` — LRU eviction when full

### localStorage Entries

| Data | File | TTL | Key pattern |
|---|---|---|---|
| ANS names | `useGetANS.ts` | 30 min | `${networkName}:${address}:name` (network-namespaced positive hit) + 5 min negative miss |
| CoinGecko market data | `useGetCoinMarketData.ts` | 20 min | `aptos-explorer-coingecko-market-v1:<coinGeckoId>` (shares 429 cooldown with `useGetPrice`) |
| AIPs list | `useGetAIPs.ts` | 2 h (`staleTime: 30 min`) | `aptos-explorer-aips-v1` |
| Genesis timestamps | `genesisTimestamp.ts` | Immutable (persistent) | `aptos-explorer-genesis-v1:<network>` for immutable networks (`mainnet`, `testnet`, `decibel`, `shelbynet`) |

---

## Polling Intervals

| Source | File | Interval | Mechanism | Purpose |
|---|---|---|---|---|
| `useGetTPS` | `useGetTPS.ts` | 30 s | `refetchInterval` | Live TPS (pauses in background tabs) |
| `AllTransactions` (`ledgerInfo`) | `app/pages/Transactions/AllTransactions.tsx` | 30 s | `refetchInterval` | Latest ledger version on `/transactions?type=all` (pauses in background tabs) |
| `useLocalnetDetection` | `app/hooks/useLocalnetDetection.ts` | 30 s | `setInterval` | Check localnet availability (2 s timeout) |

---

## External API Rate Limits

### CoinGecko (`useGetCoinMarketData.ts` & `useGetPrice.ts`)

| Setting | Value | Notes |
|---|---|---|
| `BATCH_DELAY_MS` | 1.5 s | Delay between batch requests (~40 calls/min) |
| Batch size | 250 coins | CoinGecko per-request limit |
| Rate limit handling | Shared `localStorage` 429 cooldown (`≥5 min` / `Retry-After`) + immediate loop `break` | Stops remaining batches on 429 and serves stale cached data |
| Retry | Global `shouldRetryQuery` | Fails fast on 403/429 |

---

## Cache Strategy by Data Type

| Data type | staleTime | gcTime | Refetch on focus | Rationale |
|---|---|---|---|---|
| **Immutable** (committed txns, confirmed blocks, table items) | 1 h – ∞ | 24 h | No | Never changes once confirmed |
| **Semi-static** (accounts, resources, modules) | 5–10 min | 1 h | Varies | Changes infrequently |
| **Dynamic** (TPS, recent blocks, ledger) | 5–30 s | 30 s – 5 min | No | Needs frequent refresh |
| **Metadata** (coins, ANS, FA) | 5 min – 1 h | 30 min – 24 h | No | Rarely changes |
| **Analytics** (GCS JSON) | 10 min | 1 h | No | Updated periodically server-side |
| **Pricing** (CoinGecko) | 30 min | 6 h | No | Rate-limited external API |
| **Indexer queries** (txn versions, counts) | *global default* (30 s) | *global default* (5 min) | Yes | Frequently changing data |

---

## Conditional Cache Behavior

Some hooks disable themselves based on network:

| Hook | Condition | Behavior |
|---|---|---|
| `useGetCoinList` | testnet / devnet | Uses only hardcoded coins |
| `useGetCoinMarketData` | Not mainnet **or** empty coin list | `enabled: false` |
| `useGetValidators` | Not mainnet / testnet | `enabled: false` |
| `useGetAnalyticsData` | Not mainnet | `enabled: false` |
| `useGetAccountTransactionHeatmap` | GraphQL indexer unsupported or invalid address | `enabled: false` |
| `useGetUserTransactionSummaries` | GraphQL indexer unsupported or empty versions list | `enabled: false` (falls back to throttled per-row `useGetTransaction` REST calls) |
| `useGetANS` | Invalid network or non-`.apt` name / invalid address | `enabled: false` / returns `null` |

---

## Maintenance

When adding or changing a cache time:

1. Update the relevant table in this doc
2. If you add a new `setLocalStorageWithExpiry` call, add it to the **localStorage Entries** table
3. If you add a new `refetchInterval` or `setInterval`, add it to the **Polling Intervals** table
4. If a hook delegates to another hook, list it in the delegation section rather than duplicating cache values
5. Run `pnpm lint` to verify no regressions
