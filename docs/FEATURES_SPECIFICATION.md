# Aptos Explorer — Features Specification

> **Purpose**: Canonical catalog of every user-facing feature in the explorer.
> Each section maps directly to a testable behavior. When adding or changing
> a feature, update this file in the same PR so the spec stays in sync with the
> code. Tests (unit, integration, E2E) should reference the feature IDs defined
> here (e.g. `// Covers FEAT-SEARCH-001`).
>
> **Last updated**: 2026-10-13

---

## Table of Contents

1. [Global Chrome](#1-global-chrome)
2. [Home / Search](#2-home--search)
3. [Transactions List](#3-transactions-list)
4. [Transaction Detail](#4-transaction-detail)
5. [Blocks List](#5-blocks-list)
6. [Block Detail](#6-block-detail)
7. [Account / Object Detail](#7-account--object-detail)
8. [Modules Sub-Route](#8-modules-sub-route)
9. [Validators List](#9-validators-list)
10. [Validator Detail (Delegatory)](#10-validator-detail-delegatory)
11. [Coins / Fungible Assets List](#11-coins--fungible-assets-list)
12. [Coin Detail](#12-coin-detail)
13. [Fungible Asset Detail](#13-fungible-asset-detail)
14. [Token / NFT Detail](#14-token--nft-detail)
15. [Analytics](#15-analytics)
16. [Verification](#16-verification)
17. [Wallet Integration](#17-wallet-integration)
18. [Settings](#18-settings)
19. [Theme / Color Mode](#19-theme--color-mode)
20. [Network Selection](#20-network-selection)
21. [Routing & Navigation](#21-routing--navigation)
22. [Error Handling](#22-error-handling)
23. [Rate Limiting](#23-rate-limiting)
24. [SEO / LLM Accessibility](#24-seo--llm-accessibility)
25. [Feature Flags & Conditional Behavior](#25-feature-flags--conditional-behavior)
26. [Data Integration & Caching](#26-data-integration--caching)
27. [PWA / Service Worker](#27-pwa--service-worker)
28. [Shared UI Components](#28-shared-ui-components)
29. [Analytics & Telemetry](#29-analytics--telemetry)
30. [Releases Hub](#30-releases-hub)
31. [Run Script (Advanced)](#31-run-script-advanced)
32. [Security Headers](#32-security-headers)
33. [Internationalization](#33-internationalization)
34. [User Guide](#34-user-guide)

---

## 1. Global Chrome

The app shell that wraps every page.

### FEAT-CHROME-001 — Header

| Aspect | Detail |
|--------|--------|
| **Logo** | Aptos logo links to `/`, scrolls to top. |
| **Desktop Nav** | Links: Transactions, Analytics (mainnet only), Validators, Blocks, Coins, Releases. Active link highlighted via `useLocation`. Shown when the viewport is `lg+` **and** those labels (plus network, language, help, settings, theme, wallet) fit the toolbar. "Run Script" is intentionally **not** in the public nav — it signs from the connected wallet and lives in the wallet menu (see FEAT-SCRIPT-001). |
| **Mobile Nav** | Compact chrome uses a 48px hamburger `IconButton` (glyph pinned at 24×24 so the SVG cannot overflow the tap target) that opens `HeaderOverflowMenu` with the same links, plus User Guide, Settings, language, theme toggle, and Wallet. Below `lg`, compact vs desktop chrome is owned by CSS `display` breakpoints (not `useMediaQuery`) so SSR/first paint cannot flash the hamburger on wide viewports. At `lg+`, `useCompactHeader` still measures intrinsic desktop width vs the toolbar and forces the hamburger when translated nav labels (or other chrome) no longer fit, with a 16px hysteresis so the layout does not flicker. The menu does **not** lock document scroll (MUI's default `overflow: hidden` on `body` makes the overlay appear inert on iOS Safari) and is height-capped so items including Wallet stay reachable. Header blur lives on a non-interactive `::before` layer so iOS Safari still hit-tests the hamburger and network Select. The wordmark is hidden on phones (`xs`) and shown from `sm+`, while `useCompactHeader` automatically collapses desktop nav into the hamburger when translated labels or extra chrome would overflow. |
| **Search** | Header autocomplete search (see FEAT-SEARCH). |
| **Network selector** | Dropdown to switch `?network=` param (see FEAT-NETWORK). Visible in the header on every viewport, including the installed PWA. |
| **Language selector** | A globe control with a short code (`LanguageSelect`) in the header toolbar next to the network selector on **every** viewport (`xs`–`xl`), including the installed PWA. The code is `AUTO` while the preference is browser default, otherwise the resolved catalog short code. Compact chrome also keeps a Language `MenuItem` (with the current native name as secondary text) inside `HeaderOverflowMenu`. Applies immediately (see FEAT-SETTINGS-003). |
| **Theme toggle** | Light/dark icon button (see FEAT-THEME). |
| **User guide** | Help icon (desktop) and overflow-menu item (compact) link to `/guide` (see FEAT-GUIDE-001). |
| **Settings** | Gear icon links to `/settings` page (see FEAT-SETTINGS-001). Rate Limit Drawer also links to `/settings`. |
| **Wallet connector** | Connect/disconnect wallet button (see FEAT-WALLET). |
| **Feature bar** | Colored banner when running on a non-production feature branch (see FEAT-FLAGS-004). |
| **No horizontal page scroll** | The desktop toolbar (nav, network, language, help, settings, theme, wallet) either fits the viewport or the header switches to compact chrome so the document does not scroll sideways. Longer translated nav labels collapse to the hamburger earlier than English at the same width. The compact toolbar (logo, network, language, optional share, hamburger) also fits, including in the installed PWA. |

### FEAT-CHROME-002 — Footer

| Aspect | Detail |
|--------|--------|
| **Links** | Privacy, Terms, Verification page, User Guide. |
| **Social** | GitHub, Discord, X, Medium, LinkedIn — all `rel="noopener noreferrer"`. |
| **Clear Cache** | Button clears search cache in localStorage. |
| **Copyright** | Aptos Labs attribution. |

### FEAT-CHROME-003 — Navigation Pending State

| Aspect | Detail |
|--------|--------|
| **Behavior** | Global `defaultPendingComponent` shows a loading indicator during route transitions with minimum display time to reduce flicker. Account and transaction detail routes do **not** use a blocking route `pendingComponent`; they paint in-page skeletons immediately (FEAT-ACCOUNT-013, FEAT-TXN-015). |

### FEAT-CHROME-004 — Go Back Button

| Aspect | Detail |
|--------|--------|
| **Behavior** | Renders a Back button in PageHeader only when `window.history.state.idx > 0`. Otherwise hidden. |

### FEAT-CHROME-005 — Localnet Unavailable Modal

| Aspect | Detail |
|--------|--------|
| **Condition** | `networkName === "local"` and local node at `http://127.0.0.1:8080/v1` is unreachable. |
| **Detection** | Polls local node every 30s with 2s timeout, checks for `chain_id` in response. |
| **Display** | Modal with "Cannot connect to local node", `aptos node run-local-testnet --with-indexer-api` command, "Switch to Mainnet" button. |

---

## 2. Home / Search

**Route**: `/` (full-page search via the `?search=` param)

### FEAT-SEARCH-001 — Search Input

Both search surfaces share their input tokens (placeholder, helper text, debounce, font size, icon color) via `app/pages/layout/Search/searchConstants.ts` and their result-row / group-header presentation via `app/pages/layout/Search/SearchResultRow.tsx`, so they stay visually consistent.

| Aspect | Detail |
|--------|--------|
| **Header autocomplete** | MUI `Autocomplete` (per-page header via `PageHeader`) with a shared `SEARCH_DEBOUNCE_MS` (400ms) debounce, abort on new input, localStorage result cache (1h for tx/block-only results, 5min otherwise), GTM `searchStats` tracking. |
| **Full-page search** | Home page (`/`) inline `TextField` + result list, same shared 400ms debounce, `?search=` param on `/`. Enter navigates to first result. |
| **Single-result auto-navigate** | If URL provides `?search=` and exactly one navigable result, navigate immediately (header autocomplete). |

### FEAT-SEARCH-002 — Search Types

| Input Pattern | Search Behavior |
|---------------|-----------------|
| `.apt` / `.petra` suffix | ANS name lookup via ts-sdk (`getPrimaryName`, `getName`) → account link |
| Valid Move struct | Coin lookup via `CoinInfo` resource + Panora coin list prefix match |
| Numeric | Ledger bounds (current `ledger_version` / `block_height`): every integer in range is a valid version/height, including history the serving fullnode has pruned. Grouped locale integers are accepted (`1,234,567`, `1.234.567`, Indian `12,34,567`) and searched as the ungrouped ASCII value; mixed comma+period decimals are not. Does **not** fetch a full transaction body. The containing-block row uses REST `getBlockByVersion` inside the node's window, the archive node for pruned versions, then indexer `block_height` if archive misses. |
| 32-byte hex | Parallel: transaction hash existence (fullnode, then archive node **without** API credentials so pruned hashes still match; the body is cancelled on 200; indexer has no hash column), account address, coin list |
| Valid account address | Account, FA metadata, object core, coin list. Does **not** download the full `/accounts/{addr}/resources` list. |
| Emoji-only (`/^\p{Emoji}+$/gu`) | Emojicoin market lookup: derives market address from `EMOJICOIN_REGISTRY_ADDRESS` via `createNamedObjectAddress`, verifies on-chain, returns coin + LP results |
| Generic text (length > 2) | Coin list name/symbol match + known address label match |

### FEAT-SEARCH-003 — Search Results

| Aspect | Detail |
|--------|--------|
| **Result types** | Account, Address, Transaction, Block, Coin, Fungible Asset, Object. |
| **Result row** | Shared `SearchResultRow`: leading avatar + colored type chip + label, with a trailing chevron on the spacious home-page list. Used by both the header dropdown and the home inline list. |
| **Grouping** | Results grouped by type with section headers (shared `SearchResultGroupHeader`). Account, Object, and Address rows share a single "Addresses" group — the same string often resolves to several of those, and separate groups forced an unexplained either/or choice. Rows keep their own type chips and destinations. |
| **Deduplication** | Prefer coin list coin over struct coin; drop redundant "Address" when Account/FA/Object exists. |
| **Avatars** | Token logos, known-address brand marks via `identiconKey`, blockies fallback. |
| **Fallback** | Valid-looking address with no on-chain hits → still link to `/account/...` via `createFallbackAddressResult` (no extra owned-objects round trip). |
| **GTM event** | `searchStats` event with `network`, `searchText`, `searchResult` ("notFound" or "success"), `duration`. |

### FEAT-SEARCH-004 — Home Page (non-search state)

| Aspect | Detail |
|--------|--------|
| **Widgets** | Total transactions count, CTAs to transactions/blocks/analytics. |
| **Copy** | Hero heading uses `chrome.appName`. Subtitle, CTA labels, document title, and search-result metadata read from `pages.home.*`. Empty inline search copy uses `search.emptyTitle` / `search.emptyHint`. All of these keys are in every full-UI catalog. |

---

## 3. Transactions List

**Route**: `/transactions`

### FEAT-TXLIST-001 — User vs All Toggle

| Aspect | Detail |
|--------|--------|
| **Parameter** | `?type=user` (default) or `?type=all`. |
| **User transactions** | Shows only user-submitted transactions, server-side pagination. |
| **All transactions** | Shows all transaction types, different pagination. |

### FEAT-TXLIST-002 — Function Filter

| Aspect | Detail |
|--------|--------|
| **Parameters** | `?fn_addr=` (contract address), `?fn_module=` (module name), `?fn_name=` (function name). Legacy `?fn=addr::mod::func` is auto-migrated. |
| **Progressive disclosure** | Module field requires address; function field requires module. Matches the composite DB index prefix rule. |
| **Server-side** | Applied on User Transactions, Account Transactions, and **All Transactions** (when any filter field is set) via indexer columns `entry_function_contract_address`, `entry_function_module_name`, and `entry_function_function_name`. |
| **All Transactions (unfiltered)** | Shows the mixed ledger stream from the REST API (`getTransactions`); no function filter. |

### FEAT-TXLIST-003 — Table Columns & Virtualization

| Aspect | Detail |
|--------|--------|
| **Columns** | Version (linked, with a copy control for the ungrouped ledger version), type, timestamp, sender, function, gas. |
| **Function label** | `0x1::coin::transfer` and `0x1::aptos_account::transfer` show as **Coin Transfer**. `0x1::aptos_account::transfer_fungible_assets` and `0x1::primary_fungible_store::transfer` show as **Fungible Asset Transfer** (same highlighted transfer chip, distinct label). Other entry functions show `module::function`. The same labels appear on the transaction overview function row (FEAT-TXN-002). |
| **System rows** | Genesis, block metadata, state checkpoint, block epilogue, and validator transactions (`isSystemTransaction`) show a muted "— System —" placeholder with an explainer tooltip in otherwise-empty Sender / Sent To / Function / Amount cells. User and pending transactions never show it. |
| **Pagination** | Cursor-based pagination with start param. |
| **Virtualization** | Uses `@tanstack/react-virtual` via `VirtualizedTableBody` when row count > 20. |
| **Batched hydration** | `UserTransactionsTable` (`/transactions?type=user` and `/account/$address/transactions`) hydrates all visible rows in a single Indexer GraphQL query (`useGetUserTransactionSummaries`, `staleTime: Infinity`) when GraphQL is available, falling back individually to concurrency-limited fullnode REST (`MAX_CONCURRENT_TRANSACTION_FETCHES = 6`, `AbortSignal`-aware) for non-GraphQL networks, scripts/multisigs/encrypted payloads, non-FA object transfers, or truncated chunks. |

---

## 4. Transaction Detail

**Route**: `/txn/$txnHashOrVersion/$tab`

### FEAT-TXN-001 — Tab Selection by Type

| Transaction Type | Available Tabs |
|------------------|----------------|
| User | Overview, Decibel (when the txn touches a Decibel contract), Payments (when a payment is identified), Balance Change, Events, Payload, Modules (when package/modules changed), Changes, Trace |
| Block metadata | Overview, Events, Modules (when applicable), Changes |
| State checkpoint | Overview |
| Pending | Overview, Payload |
| Genesis | Overview, Events, Payload, Modules (when applicable), Changes |
| Validator | Overview, Events, Modules (when applicable), Changes |
| Block epilogue | Overview, Events, Modules (when applicable), Changes |
| Unknown | Overview, Events, Modules (when applicable), Changes |

### FEAT-TXN-002 — User Transaction Overview

| Aspect | Detail |
|--------|--------|
| **Key fields** | Version, status, sender, fee payer, secondary signers, function, arguments, amount. The function row uses the same highlighted labels as the transactions table (FEAT-TXLIST-003): **Coin Transfer** for `0x1::coin::transfer` and `0x1::aptos_account::transfer`, **Fungible Asset Transfer** for `0x1::aptos_account::transfer_fungible_assets` and `0x1::primary_fungible_store::transfer`. Version (and the parent block height) display with locale grouping and a copy control that writes the ungrouped ASCII integer. For protocol-decrypted `encrypted_transaction_payload` values, these fields use the fullnode-provided decrypted entry function; ciphertext is never decrypted in the browser. An **Encryption** row (chips for encrypted state and epoch) appears when the payload type is `encrypted_transaction_payload`. Pending or failed-decryption payloads show an "Encrypted Transaction" function line (and any `claimed_entry_fun`) instead of a blank function. |
| **Field tooltips** | Info icons on **Status**, **Receiver**, **Smart Contract**, **Amount**, and **Signature** explain the row. Status is success or failure (a failed transaction stays on chain). Receiver is the account that received assets in a transfer. Smart Contract is the account that published the called Move module (glossary link). Amount is APT moved, the larger of total APT deposited and withdrawn. Signature is the authorizing digital signature (sender, and optionally a fee payer or secondary signers), with a glossary link. The same status tooltip appears on other transaction-type overviews; signature also appears on pending transactions. |
| **Actions section** | Rich parsing of DEX swaps, LSD operations, liquidity events (see FEAT-TXN-009). Decibel perp orders include `place_bulk_orders_to_subaccount` and `place_bulk_orders_to_subaccount_with_repricing` (bulk; the latter adds `max_collapse_size` for crossing-leg collapse). |
| **Gas** | Gas fee, storage refund, net gas, gas unit price, max gas, VM status. |
| **Block** | Link to parent block, with the same copy control as version for the ungrouped height. |
| **Timestamps** | Expiration and execution timestamp. |
| **Signature** | Table-style breakdown (same layout family as FeeStatement on Events); hex fields use expandable hash chips; nested or unknown shapes fall back to JSON. |
| **Hashes** | State, event, and accumulator root hashes. |
| **Replay protection** | Nonce display when applicable (vs sequence number). |

### FEAT-TXN-003 — Balance Change Tab

| Aspect | Detail |
|--------|--------|
| **Data source** | Indexer `fungible_asset_activities` (GraphQL `transaction_version` as `bigint`, matching the schema); when that response is empty or has no usable `amount` values, fallback to raw event parsing (`parseRawEventsForBalanceChanges`). |
| **Views** | Aggregated and non-aggregated balance changes. |
| **Verification filter** | Mainnet: Verified / Recognized / All asset filter via `VerifiedCell`. |
| **Table** | Address, asset, amount, type columns. |

### FEAT-TXN-012 — Modules Tab (package / bytecode changes)

| Aspect | Detail |
|--------|--------|
| **Visibility** | Shown only when the transaction has at least one `0x1::code::PublishPackage`-style event (type suffix `::code::PublishPackage`) or write-set rows `write_module` / `delete_module`. Inserted immediately before **Changes** when present (user, genesis, validator, block metadata/epilogue, unknown types). |
| **Publish rows** | Lists `code_address` and **New publish** vs **Upgrade** from event `is_upgrade`. |
| **Bytecode rows** | Lists each `write_module` / `delete_module` with account address and module name (from module ABI when available). **Code** link opens `/account/{address}/modules/code/{module}` for successful writes with a known module name. |

### FEAT-TXN-004 — Events Tab

| Aspect | Detail |
|--------|--------|
| **Display** | Collapsible list per event, JSON view. |
| **FeeStatement** | Special `FeeStatementEventView` for `0x1::transaction_fee::FeeStatement`. |
| **Multisig events** | Special `MultisigEventView` for `0x1::multisig_account::*` events (e.g. `TransactionExecutionSucceeded`, `TransactionExecutionFailed`, `ExecuteRejectedTransaction`, `CreateTransaction`, `Vote`, `AddOwners`, `RemoveOwners`, `UpdateSignaturesRequired`, `MetadataUpdated`). Renders a colored summary chip, labeled rows (addresses as `HashButton`s, vote as Approved/Rejected chip, execution error breakdown), a raw-JSON toggle, and surfaces unconfigured fields. Normalizes the v1 `*Event` suffix and the v2 module-event name to the same renderer. Unknown `0x1::multisig_account::*` event types fall back to the raw JSON view. |
| **Multisig payload decoding** | `decodeMultisigTransactionPayload` (`decodeMultisigPayload.ts`) BCS-decodes the stored payload bytes — the execution events' `transaction_payload` and a `CreateTransaction` event's inner `transaction.payload` — into the underlying entry function (function id linked to its Move source, type arguments, and arguments) with a "Decoded" chip and a toggle back to the encoded bytes. Uses the Aptos TS SDK (`MultiSigTransactionPayload` / `EntryFunction`); falls back to a raw hex byte view (with byte length) when the bytes are empty (payload-hash-only) or undecodable. `CreateTransaction` also shows the creator, creation time, and per-owner votes. |
| **Typed argument decoding** | `decodeMoveArgument` (`decodeMoveArgument.ts`) decodes each raw BCS argument into a typed value using the function's parameter types from the module ABI (fetched via `useGetAccountModule`, leading `signer`/`&signer` stripped). Supports `address` (→ account `HashButton`), `0x1::object::Object<…>` (→ object `HashButton`), `0x1::string::String`, `bool`, `u8`–`u256`, `vector<u8>` (hex bytes), nested `vector<…>`, and `0x1::option::Option<…>`; each value is labeled with a `MoveFunctionParamTypeBadge`. Unsupported types (custom structs, generics), undecodable bytes, or an unavailable ABI fall back to the raw argument bytes. |
| **Argument name resolution** | Decoded arguments and type arguments are labeled with their source names when resolvable, via the shared `useEntryFunctionArgNames` hook (manual override registry → Move source from the account's `PackageRegistry`, signer slots dropped by ABI position). Falls back to positional labels (`#0`, `T0`). The same hook backs the overview `TransactionArguments` view (FEAT-TXN-011). |
| **Module events** | Hide zero GUID fields. |
| **Small screens** | Below the `md` breakpoint, Fee Statement and Decibel formatted views use stacked label/value blocks instead of fixed two-column tables; nested bid/ask price tables stack rows; `JsonViewCard` stays within the content width. Event type uses a fit-width title column (`ContentRow` `titleLayout="fit"`) so long types wrap cleanly. Layout uses shared `ResponsiveKeyValueTable` / `ResponsiveKeyValueRow` (see FEAT-UI-005). |

### FEAT-TXN-005 — Payload Tab

| Aspect | Detail |
|--------|--------|
| **Display** | Collapsible payload with JSON view. Long strings expand/collapse on value click without copying; desktop row-level hover/focus copy buttons and touch-device persistent copy actions copy the complete raw value, while a touch-only full-JSON copy action is available and text remains selectable. Encrypted payloads show encrypted / decrypted / decryption-failed state chips, encryption epoch, optional claimed entry function, separate decrypted-payload JSON when supplied by the fullnode, and the original encrypted payload JSON. |
| **Script decompile** | For `script_payload`, embeds `ScriptBytecodeDecompiler` — decompiles hex bytecode via WASM Move decompiler, shows decompiled Move or bytecode disassembly with copy/download/expand modal. |

### FEAT-TXN-006 — Changes Tab

| Aspect | Detail |
|--------|--------|
| **Display** | Write-set changes with table-item enrichment (handle → enclosing account). |
| **Awareness** | Object/collection/token aware display. |

### FEAT-TXN-007 — Debug Section

| Aspect | Detail |
|--------|--------|
| **Display** | Accordion at bottom of Overview tab with raw JSON and fullnode API link. |

### FEAT-TXN-008 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/txn/$txnHashOrVersion` (no tab) redirects to `/txn/$txnHashOrVersion/overview` for every transaction type. |
| **Legacy overview paths** | `userTxnOverview`, `blockMetadataOverview`, `blockEpilogueOverview`, `stateCheckpointOverview`, `pendingTxnOverview`, `genesisTxnOverview`, `validatorTxnOverview` (and `unknown`) rewrite to `overview`. |
| **Invalid tab** | Rewrites to the first tab for the transaction type. |

### FEAT-TXN-009 — Transaction Actions Parsing

| Aspect | Detail |
|--------|--------|
| **Location** | `UserTransactionOverviewTab.tsx` → `TransactionActionsRow`. |
| **DEX swaps** | ThalaSwap (v1, v2, CL), Liquidswap (v0, v0.5), PancakeSwap, SushiSwap, AnimeSwap, Obric, Aux Exchange, Cellana Finance, Thetis Market, Cetus, Hyperion, Tapp, Earnium. The same parsers apply to fullnode-decrypted encrypted entry-function payloads. |
| **LSD/staking** | Amnis, TruFi, ThalaLSD, Kofi. |
| **Other actions** | Econia order/fill, Circle CCTP bridge out/in (with cross-chain recipient formatting for EVM, Noble bech32, Solana base58, Sui, Aptos), token mint/burn, object transfer, fungible transfers, legacy token deposit/withdraw, claim fees/rewards, add/remove liquidity, **confidential asset** (transfer with encrypted amount hidden; deposit/withdraw with plaintext amounts; register, rollover, normalize, key rotation). Event parsers live in `app/pages/Transaction/confidentialAsset/parseConfidentialAssetEvents.ts` with payload fallbacks for common entry functions. |

### FEAT-TXN-010 — Transaction Trace Tab (Sentio)

| Aspect | Detail |
|--------|--------|
| **Condition** | User transactions only. Trace data fetched only on mainnet (Sentio `networkId: 1`). |
| **Data source** | Sentio call trace API (`https://app.sentio.xyz/api/v1/move/call_trace`). |
| **Display** | `CallTraceGraph` tree rendering `SentioCallTraceNode` with module/function links, gas info. |
| **Fallback** | Non-mainnet: info alert "traces are only fetched for Aptos mainnet". |
| **External link** | Link to Sentio's transaction trace viewer for mainnet transactions. |

### FEAT-TXN-011 — Argument Display

| Aspect | Detail |
|--------|--------|
| **Name resolution** | Function argument name overrides registry (see FEAT-DATA-003) → Move source extraction → positional fallback. Implemented by the shared `useEntryFunctionArgNames` hook (also used by the multisig payload decoder, FEAT-TXN-004). |
| **Type badges** | `MoveFunctionParamTypeBadge` with shortened type tags (Object, String, Option, vector, etc.). |
| **Layout** | Desktop: auto-layout table with compact columns. Mobile: `ArgumentCard` stack. |

### FEAT-TXN-013 — Multisig Transaction Identification

| Aspect | Detail |
|--------|--------|
| **Detection** | `isMultisigTransaction` (`app/pages/Transaction/utils.tsx`): true when the transaction has a `multisig_payload`, or when it emits any `0x1::multisig_account::*` event. |
| **Title** | `Transaction/Title.tsx` renders the heading as **"Multisig Transaction"** with a primary outlined **"Multisig"** chip (groups icon) next to the `<h1>` when detected. |
| **Metadata** | Page `<title>`, description, and keywords (`multisig`, `multi-signature`) reflect multisig transactions. |
| **Function label** | `TransactionFunction.tsx` renders a styled **"Multisig Transaction"** `CodeLineBox` (groups icon) for multisig executions without an inner entry-function payload. |

### FEAT-TXN-014 — Pruned History Fallback (Archive then Indexer)

| Aspect | Detail |
|--------|--------|
| **Order** | Serving public fullnode REST first. If that misses (HTTP 404/410/`version_pruned`, or HTTP 401 after the SDK retries `410 Gone` against a same-site archive while forwarding the explorer API key), retry the **archive node** REST API **without** credentials. If the archive also misses or cannot answer, reconstruct from **indexer GraphQL** (numeric versions only). Hash lookup cannot use the indexer (no hash column); those URLs skip GraphQL. |
| **Archive URL** | Prefer the node's advertised `archival_endpoint` / `x-aptos-archival-endpoint` (cached version-0 probe). If a 410 has no hint, or the probe fails, derive `archive.{rest}` from Aptos Labs `api.*` hosts, else use the network default (`archive.mainnet.aptoslabs.com` / `archive.testnet.aptoslabs.com`). Archive hosts 401 when the explorer API key is forwarded. |
| **Indexer reconstruction** | `getTransaction` queries indexer GraphQL (`user_transactions`, `block_metadata_transactions`, `signatures`, `fungible_asset_activities`, `table_items`) and maps a `Types.Transaction` for `/txn/$txnHashOrVersion` pages, per-row user-transaction tables, CSV export, and object-creation scans only after archive REST misses. |
| **Mapped fields** | Version, sender, sequence number, timestamps, max gas, gas unit price, entry function id, signature, success + `gas_used` from the FA gas-fee activity, table-item write-set rows. Events, payload arguments, resource changes, and hashes are omitted when the indexer does not store them. Archive-sourced pages keep the full REST body. |
| **UI** | Indexer-sourced pages show an info alert that some fields may be missing. Empty transaction hashes and state/event/accumulator hashes are hidden rather than shown blank. Balance Change still loads from `fungible_asset_activities` (FEAT-TXN-003). |

### FEAT-TXN-015 — Progressive Transaction Page Load

| Aspect | Detail |
|--------|--------|
| **Route loader** | Prefetches the transaction (`transactionQueryOptions`) and returns immediately — it does not `await` the fetch, so navigation is not blocked on the fullnode. Prefetch uses the same `getTransaction` path as the page (fullnode → archive → indexer — FEAT-TXN-014). |
| **First paint** | Page chrome (header), a "Transaction" title, the URL hash/version, tab-strip skeletons, and overview skeletons render while the transaction is in flight. The previous full-page `null` loading state is gone. |
| **Organize then fill** | Tab set, type chip, and overview body wait on the transaction object (needed to choose tabs). Secondary rows such as the parent block populate with their own skeletons after the overview is visible. Indexer-sourced reconstructed txns still show the FEAT-TXN-014 info alert once data arrives. |
| **Errors** | After archival + indexer fallbacks fail, render `TransactionError` (including typed `NOT_FOUND`). An empty success response shows an in-page error alert. |

### FEAT-TXN-016 — Payments Tab

| Aspect | Detail |
|--------|--------|
| **Route** | `/txn/$txnHashOrVersion/payments`. User transactions only (placed after Overview / Decibel, before Balance Change). The tab is **omitted** when identification finds no payment steps (fees-only and unrecognized patterns). A `/payments` URL then rewrites to Overview. |
| **Goal** | Explain *what was paid* in plain language: who sent what to whom, which fees were charged, and whether any step was confidential or went through a partner. |
| **Identified kinds** | **Peer-to-peer** (`0x1::coin` / `aptos_account` / `primary_fungible_store` / `fungible_asset::transfer` and matching Deposit/Withdraw hops). **Controlled (through a partner)** — `transfer_with_ref` / dispatchable FA, non-framework modules that move funds, and multi-hop A→intermediary→B. **Confidential** — `0x1::confidential_asset` transfers; encrypted amounts are never shown. Connecting a wallet highlights whether you are sender/recipient but does **not** decrypt ciphertexts (wallets do not expose the confidential-asset decryption key). **Public → confidential** deposits and **confidential → public** withdraws show plaintext `u64` amounts from events. **Exchange** — swap events (generic `Swap*` parser including Pancake-style `amount_x_in` / `amount_y_out`) and, when no swap event exists, inferred inputs/outputs from mixed-asset movements. |
| **Fees** | Always shown for user transactions: execution, I/O, storage fee, storage refund, net (from `0x1::transaction_fee::FeeStatement` when present, else `gas_used × gas_unit_price`). Fee payer / sponsor is labeled when the signature carries `fee_payer_address`. Same-asset withdraw-minus-deposit skims are called out as partner/protocol fees. |
| **Multi-step flow** | When two or more payment steps are identified, **or** a single step has multiple payment legs (for example a swap's input and output), render a flow diagram (same graph as a Mermaid `flowchart LR`) with copyable Mermaid source. Network-fee edges alone do not trigger the diagram. |
| **Data source** | Transaction body (payload, events, write-set) plus indexer `fungible_asset_activities` already used by FEAT-TXN-003. **No extra REST/view walk.** A client-side call-graph tracker is stubbed (`CLIENT_SIDE_PAYMENT_TRACKER.enabled = false`) because it would multiply API usage. |
| **Empty** | The tab is not shown when no payment step is identified. If the panel still renders (tests, overridden tab lists), it explains "Network fees only" or "No payment identified". Failed user transactions still describe the intended payment, prefixed as failed. |

### FEAT-TXN-017 — Post-Quantum Signature Indicator

| Aspect | Detail |
|--------|--------|
| **Detection** | `extractPostQuantumSignatureInfo` / `getTransactionPostQuantumInfo` (`app/utils/postQuantumSignature.ts`): detects post-quantum signatures (AIP-137 `SLH-DSA-SHA2-128s` — both aptos-core REST `slh_dsa__sha2_128s` and TS SDK / indexer `slh_dsa_sha2_128s` — FIPS 204 `ML-DSA-44` — both aptos-core REST `ml_dsa44` and `ml_dsa_44` — plus forward-compatible NIST PQC families such as ML-DSA-65/87 and FN-DSA) across `single_sender`, `single_key_signature`, `multi_key_signature` (checking actual signing entries), `multi_agent_signature`, `fee_payer_signature`, and indexer-reconstructed flat signature rows. |
| **Transaction tables** | `TransactionsTable` (desktop `Version` cell and mobile `TransactionCard`) shows an unmistakable lock + `PQ` pill (`PostQuantumTransactionBadge` `variant="compact"`) with an explainer tooltip naming the PQ scheme (and linking to AIP-137 when `SLH-DSA-SHA2-128s` is present). Mobile `TransactionDetailDialog` shows the full lock + `Post-Quantum` chip. |
| **Transaction detail header** | `Transaction/Title.tsx` shows a prominent lock + `Post-Quantum · <scheme>` chip next to the `<h1>` (visible across all tabs for user and pending transactions) and adds `post-quantum`, `quantum-resistant`, and the scheme name to `PageMetadata` keywords. |
| **Signature breakdown** | `SignatureOverviewTable` renders a `PostQuantumSignatureBanner` (lock icon, "Post-Quantum Signature" title, scheme chip, quantum-resistant explanation, partial-signer note when only some signers are PQ, and AIP-137 link when `SLH-DSA-SHA2-128s` is present), humanizes `slh_dsa__sha2_128s` / `slh_dsa_sha2_128s` to `SLH-DSA-SHA2-128s` (32-byte / 7,856-byte descriptions) and `ml_dsa44` / `ml_dsa_44` to `ML-DSA-44` (1,312-byte / 2,420-byte descriptions) with inline `Post-Quantum` lock badges, and formats `single_key_signature` / `multi_key_signature` as structured rows instead of raw JSON. |
| **Account Info** | `accountKeyType.ts` recognizes `SLH-DSA-SHA2-128s` and `ML-DSA-44` and nested `single_key_signature` / `multi_key_signature` authenticators; `Account/Tabs/InfoTab.tsx` shows an inline lock + `Post-Quantum` badge alongside PQ key types. |

---

## 5. Blocks List

**Route**: `/blocks`

### FEAT-BLOCKS-001 — Recent Blocks Table

| Aspect | Detail |
|--------|--------|
| **Data** | Ledger info (cursor height) + REST `getBlockByHeight` for each row (same source as block detail). Block fetches use the same API key as the rest of the app (embedded `VITE_*` key or per-network Settings override on `useSdkV2Client` / `useAptosClient`). React Query keys include a **non-secret** API key identity so changing the override does not reuse cached responses from the old key. Requests are **limited concurrency** (not all rows in parallel) to reduce edge/CDN 429s when refreshing. Default page size is **20** rows. |
| **Pagination** | Previous and Next move between inclusive height ranges. The live tip (`/blocks` with no range) follows ledger height instead of a page index, because the tip advances continuously. A frozen window is `/blocks?start={oldest}&end={newest}` (both inclusive). `?start={newest}` alone remains the legacy cursor: a default-sized window ending at that height. The default window is **20** heights; a requested range is capped at **100**. Next returns to the live tip when the following window would reach the current ledger height. Previous stops at height 0. A short window that starts at height 0 steps forward by the default 20 so later windows stay aligned with the tip. |
| **Columns** | Block height (linked, with a copy control for the ungrouped height), proposer, timestamp, transaction count. Optional first/last version columns use the same copy control. |
| **Virtualization** | Uses `VirtualizedTableBody` for large result sets. |

---

## 6. Block Detail

**Route**: `/block/$height/$tab`

### FEAT-BLOCK-001 — Tabs

| Tab | Content |
|-----|---------|
| `overview` | Block height, proposer, epoch, round, timestamp, hash, first/last version. Height, first/last version, and previous/next block display with locale grouping and a copy control that writes the ungrouped ASCII integer. |
| `transactions` | List of transactions in the block. |

| Aspect | Detail |
|--------|--------|
| **Pruned history** | `/block/$height` (and by-version lookups) use serving fullnode REST first. The indexer does not expose a full REST-shaped block body, so a prune/404/401 falls through to the archive node without credentials (same URL discovery as FEAT-TXN-014). Recent-blocks list stays on the serving fullnode window. |

### FEAT-BLOCK-002 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/block/$height` → `/block/$height/overview`. |

---

## 7. Account / Object Detail

**Route (account)**: `/account/$address/$tab`
**Route (object)**: `/object/$address/$tab`

### FEAT-ACCOUNT-001 — ANS Name Resolution

| Aspect | Detail |
|--------|--------|
| **Behavior** | `.apt` names resolved to addresses via ts-sdk (`getPrimaryName`, `getAccountNames`, `getName`). Primary name shown in title when available. Mainnet/testnet only. |
| **Scam check** | Known scam addresses filtered from ANS display. |

### FEAT-ACCOUNT-002 — Balance Card & Total Portfolio USD

| Aspect | Detail |
|--------|--------|
| **APT balance** | Formatted APT balance via `useGetAccountAPTBalance`. While the query is in flight the card shows a skeleton instead of hiding. |
| **APT USD estimate** | On mainnet, fetches CoinGecko APT price (`useGetPrice`, cached `5 min` stale / `30 min` gc; see FEAT-DATA-001) and shows fiat estimate immediately alongside APT balance with tooltip showing rate. |
| **Total Portfolio USD** | On mainnet (GraphQL-enabled networks), `useGetAccountPortfolioUsd` progressively aggregates USD value across all **verified and recognized** (`NATIVE_TOKEN`, `LABS_VERIFIED`, `COMMUNITY_VERIFIED`, `RECOGNIZED`) coins and fungible assets via `useGetAccountNonZeroCoins` (non-zero balances only, bounded sequential pagination without a preliminary count query — capped at 1 page on non-`coins` tabs with automatic full-cache seeding when `<100` rows, page-1 reuse on `/coins`, and a `+` suffix on `BalanceCard` if truncated at 100 assets) + `useGetCoinList` (Panora prices with localStorage caching and degraded-fallback staleTime + CoinGecko APT fallback), strictly excluding unverified, spam, and banned assets (`isPortfolioEligibleVerification`). Renders non-blockingly on `BalanceCard` (APT balance appears first; inline skeleton while portfolio loads) with priced asset count and tooltip, and omits cleanly on non-mainnet networks or when unavailable. `CoinsTab` / `CoinsTable` reuses the same summary (`computePortfolioUsdSummary`) to show a Total Portfolio header and per-asset `% share` on eligible priced coins (desktop table + mobile cards). |
| **DeFi links** | Dropdown: Lightscan (`aptos.lightscan.one/portfolio/$address`), Yield AI (`yieldai.app/portfolio/$address`). Default: Yield AI. External links with `rel="noopener noreferrer"`. |

### FEAT-ACCOUNT-003 — Banners

| Banner | Condition | Content |
|--------|-----------|---------|
| Known address branding | `useKnownAddressBranding` match | Logo (with optional `iconBadge` overlay, e.g. "0x1"), description. Per-network data from `knownAddressBranding.ts`. |
| Defunct protocol | Mainnet, `getDefunctProtocol` match | "MAY BE DEFUNCT" warning. "Withdraw Funds" button if withdrawal plugin exists (currently no plugins registered). Dialog shows owner %, operator fee, entry function, but no in-app tx submission. Registry in `app/data/defunctProtocols.ts` covers labeled mainnet protocols that have shut down or are winding down. Known-address labels tagged `// defunct`, `// winding_down`, or `// deprecated` in `app/data/mainnet/knownAddresses.ts` must have a matching registry row. |
| Aptos Names promo | `useGetInDevMode` true (dev/earlydev mode) | ANS claim CTA. |
| Petra Vault (multisig) | Account is multisig | "MULTISIG" pill + Petra Vault onboarding link. Vault embeds explorer under FEAT-SEC-001 (`frame-ancestors` allowlist). |

### FEAT-ACCOUNT-004 — Object Detection & Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | If address at `/account/...` is a pure object (has `ObjectCore` but no `0x1::account::Account` resource) → redirect to `/object/...`. The redirect waits until the four layout resource probes have settled (not the full resource list) so the page can paint first. |
| **Path preservation** | Uses `pathname.replace(/^\/account\//, "/object/")` so the full path (including `/modules/code/...` suffixes) and query string are preserved. |

### FEAT-ACCOUNT-005 — Tab Set (Account)

| Condition | Tabs |
|-----------|------|
| GraphQL on | transactions, coins (Assets), tokens (NFTs), resources, modules, analytics, info |
| GraphQL off | transactions, resources, modules, info |
| Multisig + GraphQL | transactions, multisig, coins, tokens, resources, modules, analytics, info |
| Object + GraphQL | transactions, coins, tokens, resources, modules, analytics, info |
| Object − GraphQL | transactions, resources, modules, info |

### FEAT-ACCOUNT-006 — Transactions Tab

| Aspect | Detail |
|--------|--------|
| **Mode selection** | Implicit — GraphQL available → `AccountAllTransactions` (all involvement); otherwise → `AccountTransactions` (sender-only via REST). No user-facing toggle. |
| **Function filter** | `?fn_addr=`, `?fn_module=`, `?fn_name=` filter support (queries `user_transactions` by sender, not full account history). Changing the filter resets `?page=` to 1. |
| **Pagination** | URL-driven via `?page=` for both the GraphQL path (filtered and unfiltered) and the REST fallback. Other search params (`type`, `network`, `fn_*`) are preserved across pagination clicks. The shared `PageNumberPagination` component (`app/components/PageNumberPagination.tsx`) drops the redundant `?page=1` so canonical URLs stay short. The REST fallback clamps an out-of-range `?page=` to the available pages (so a shared deep link still renders the closest valid page). |
| **Loading** | Version list, per-row transaction fetches, and the REST fallback show table/card skeletons instead of an empty table or a centered spinner. The "Transaction History Limited" banner is not shown while the count query is still in flight. |
| **Rate limit handling** | GraphQL path has retry + exponential backoff + user message on 429. |

### FEAT-ACCOUNT-007 — Assets (Coins) Tab

| Aspect | Detail |
|--------|--------|
| **Data** | `useGetAllAccountCoins` merged with Panora/coin list. |
| **Table** | Asset name, symbol, balance, type. Virtualized for large sets. |
| **Confidential** | For fungible assets (v2), and for legacy coins when Panora lists a paired FA metadata address, the explorer calls `0x1::confidential_asset::has_confidential_store`. When true, the amount column shows **Confidential balance (amount N/A)** and USD shows **N/A** (individual balances are private). |

### FEAT-ACCOUNT-008 — NFTs (Tokens) Tab

| Aspect | Detail |
|--------|--------|
| **Data** | `useGetAccountTokens` with count. |
| **Table** | Token name, collection, property version, amount. |
| **Scam detection** | Collections in `labsBannedCollections` → "Dangerous" icon with tooltip (reason text). |
| **Pagination** | `?page=` param, 20 per page. |

### FEAT-ACCOUNT-009 — Resources Tab

| Aspect | Detail |
|--------|--------|
| **Display** | Collapsible cards per Move resource type. Most resources use `JsonViewCard`. Structured summaries (with collapsible raw JSON): `0x1::decryption::PerEpochEncryptionKey`, `0x1::decryption::PerBlockDecryptionKey`, `0x1::confidential_asset::GlobalConfig`. |

### FEAT-ACCOUNT-010 — Info Tab

| Aspect | Detail |
|--------|--------|
| **Account info** | Sequence number, auth key (rotation hint), key type, public key. When `0x1::account::Account` is missing, the address is a stateless account (AIP-115). If it holds funds (positive fungible-asset or APT balance) or has sent a transaction, the tab shows sequence number `0` and an authentication key equal to the address. An unused address stays empty. The on-chain resource wins when it exists. |
| **Key type** | Authentication scheme inferred from the latest transaction submitted by the account via `useGetAccountKeyType` (`resolveAccountKeyType`). Queries the serving fullnode first (`start = sequence_number - 1`), falls back to uncredentialed archival REST (`fetchAccountTransactionsFromArchival`) when the fullnode has pruned that sequence number (returning `[]` or 410/404), then falls back to Indexer GraphQL (`user_transactions` filtered by `(sender, sequence_number)`) when archival is unavailable, and performs a bounded `account_transactions` lookup for `sequence_number === 0` (AIP-115 stateless / AIP-123 orderless accounts) or rotated keys with post-rotation orderless transactions. Recognizes `ed25519_signature` (Ed25519), `multi_ed25519_signature` (Multi-Ed25519, K-of-N), `secp256k1_ecdsa_signature`, `single_key_signature` / `multi_key_signature` (both nested REST and flat indexer shapes, including Passkey/WebAuthn over Secp256r1, Keyless, Federated Keyless, SLH-DSA-SHA2-128s, and ML-DSA-44), `abstract_signature` (Derivable Account Abstraction for Solana/Ethereum/Sui and custom Account Abstraction), `no_account_signature`, and flattened/wrapped `single_sender` variants. Multi-agent and fee-payer authenticators are unwrapped to the relevant signer first. For MultiKey / Multi-Ed25519, each constituent sub-key type is listed in order. Loading, fail-fast error (`retry: false`), and "no transactions yet" states are handled. |
| **Public key** | Cryptographic public key(s) inferred from the latest transaction submitted by the account and **verified against the account's current on-chain `authentication_key`** by deriving the Aptos authentication key (`SHA3-256(preimage \|\| scheme)`) across legacy Ed25519, legacy Multi-Ed25519, unified SingleKey (`ed25519`, `secp256k1_ecdsa`, `secp256r1_ecdsa`, `keyless`, `federated_keyless`, `slh_dsa__sha2_128s`, `ml_dsa44`), and unified MultiKey schemes. Displayed with a copy control (and per-sub-key labels for MultiKey / Multi-Ed25519) **only when the derived authentication key matches `accountData.authentication_key`**. When the account has submitted no transactions yet, when the key was rotated after the latest transaction (so the derived hash does not match), or when the scheme has no verifiable public key (e.g. account abstraction), displays `Unknown (not recorded on-chain yet)`. |
| **Object info** | Owner, transferability. |
| **Object refs** | Transfer/delete/extend ref chips via `useGetObjectRefs` (scans nested structures in transaction data). |

### FEAT-ACCOUNT-011 — Multisig Tab

| Aspect | Detail |
|--------|--------|
| **Data** | `0x1::multisig_account::MultisigAccount` resource. |
| **Display** | Required signatures, next sequence number, owners (hash buttons), pending transactions (creator, time, votes), event counters (create/execute/reject/vote/add/remove owners/update threshold), raw JSON. |

### FEAT-ACCOUNT-012 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/account/$address` → `/account/$address/transactions`. Same for `/object/$address`. |
| **Legacy params** | `?tab=` → `/$tab`; `?modulesTab=` on exact 2-segment path → modules route. Network and other relevant query params preserved. |
| **Feature-flag redirect** | When `ACCOUNT_ANALYTICS_ENABLED` is `false` in `app/utils/routeRedirects.ts`, direct visits to `/account/$address/analytics`, `/object/$address/analytics`, `?tab=analytics`, and `#analytics` redirect to `transactions` while preserving `network` and other query parameters. Currently enabled (`ACCOUNT_ANALYTICS_ENABLED = true`). |

### FEAT-ACCOUNT-013 — Progressive Account Page Load

| Aspect | Detail |
|--------|--------|
| **Route loader** | Does not `await` data and is **tab-aware**. Prefetches four layout resources (`0x1::account::Account`, `ObjectCore`, `0x4::token::Token`, `MultisigAccount`) plus APT balance in the first tick. Indexer transaction count/versions (`accountTxnCount`, `accountTxnVersions`) prefetch only on the `transactions` tab; the full `getAccountResources` list prefetches (after layout settles) and fetches in `AccountPage` **only** on the `resources` tab. |
| **First paint** | Header, title (address hash when known), a balance-card skeleton, and default tabs render immediately. The blocking `LoadingModal` overlay is gone. |
| **Organize then fill** | Title flags (object / token / multisig / deleted) and the object-page redirect wait on the four layout probes, not the full resource list. GraphQL transaction history starts as soon as the address is known. Resources / Info / Multisig tab bodies skeleton until layout (and, for Resources, the full list) arrives. |
| **404s** | Missing layout resources are treated as absent, not page failures. A missing `0x1::account::Account` resource is a stateless account, so the page does not show an "Account Not Found" warning. Invalid addresses, unresolved ANS names, and non-404 load failures still show an error. |

### FEAT-ACCOUNT-014 — "Not Found on Network" (object route)

| Aspect | Detail |
|--------|--------|
| **Trigger** | On `/object/...`, when all four layout probes come back absent (no Account, ObjectCore, Token, or Multisig resource, and no non-404 probe error) the address has no state on the current network — e.g. a mainnet object opened on testnet (`isNotFoundOnNetwork` in `app/pages/Account/hooks/useAccountPageLayout.ts`). |
| **Message** | Title and description read "Not Found on {network}" / "This address has no on-chain data on {network}…" instead of the old "Deleted Object", which falsely implied data destruction. The address may still have state on other networks. |
| **Switch CTA** | `NetworkNotFoundNotice` renders one-click buttons for the other public networks (same visibility rule as the header `NetworkSelect`: no hidden networks, no localnet). Buttons switch network the same way as `NetworkSelect`: `setNetworkName` plus navigating to the same path with `search: {network}`. |
| **Deleted vs missing** | "Deleted Object/Token Object" copy remains only when the address still has some resource on this network but lacks ObjectCore — a genuine deletion-shaped state. |
| **i18n** | `pages.account.notFoundOnNetworkTitle/Body/Try` in every shipped catalog. |

### FEAT-ACCOUNT-015 — Analytics Tab (Heatmap, Top Modules, Counterparties, Gas & Activity)

| Aspect | Detail |
|--------|--------|
| **Route** | `/account/$address/analytics` and `/object/$address/analytics` (`ACCOUNT_ANALYTICS_ENABLED = true` in `app/utils/routeRedirects.ts`). Included in GraphQL-enabled tab sets before `info`; direct URL visits on non-GraphQL networks display an indexer-unavailable empty state. |
| **Sub-tabs** | Secondary `StyledTabs` bar inside `AnalyticsTab` with 4 sub-tabs, defaulting to **Transaction Heatmap** (`heatmap`): **Transaction Heatmap** (`heatmap`), **Top Modules / dApps** (`modules`), **Top Counterparties** (`counterparties`), and **Gas & Activity** (`gas`). Non-default sub-tabs are code-split via `React.lazy` + `Suspense` so `chart.js` and breakdown UIs never load until selected. |
| **Data fetching** | `AnalyticsTab` is code-split via `React.lazy` + `Suspense` (`AnalyticsTabSkeleton`) behind a post-hydration client mount guard in `AccountTabs` (preventing React `#419` SSR hydration errors), and `useGetAccountTransactionHeatmap` is never prefetched in route loaders—it runs only when the Analytics tab is mounted. The core `useInfiniteQuery` fetches a single lightweight page of 100 `account_transactions` joined only with `user_transaction` (`timestamp`, `sender`, `entry_function_*`)—with no `fungible_asset_activities` lateral join and no `offset`—for fast cold first paint, plus an on-demand **Load older history** button using keyset pagination (`transaction_version < $cursor`, up to 10 pages / 1,000 transactions). **Transaction Heatmap** and **Top Modules / dApps** consume only the core query (0 extra queries). **Gas & Activity** lazily fetches `fungible_asset_activities(where: {transaction_version: {_in: $versions}, is_gas_fee: {_eq: true}})` per immutable 100-version page chunk only when active. **Top Counterparties** renders immediate baseline `sender`/`contractAddress` counterparties and lazily enriches non-gas transfer activities via chunked `_in` queries only when active (with `resolveName={false}` on `HashButton` to avoid 31 concurrent ANS lookups). All analytics queries use a real `AbortController` with a 10 s timeout, fail fast (`retry: false`; `TimeoutError` and `AbortError` are non-retryable globally in `isNonRetryableError`), cache aggressively (`staleTime: 10 min`, `gcTime: 1 h`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false`), and use `refetchOnMount: (q) => q.state.status === "error"` so fresh data stays cached across tab switches while transient errors recover on revisit. Accounts whose sampled records contain only non-user/system transactions stop after 1 page and render a dedicated explanation with optional Load older history. |
| **Transaction Heatmap** | 7-row (Sun–Sat) × week-column calendar grid supporting **Last 365 Days** (default) or any calendar year present in the account's sampled history (leap-year safe). Respects the user's `timestampTimeZone` setting (UTC or local). Dynamic 5-level intensity scale (0–4) with quantile thresholds and Aptos light/dark color ramps, localized month & weekday labels, hover/focus floating tooltip, clickable day selection + live readout, keyboard arrow/`Home`/`End` cell navigation, intensity legend, and 4 `StatTile` KPIs (Transactions, Active Days, Peak Day, Longest Streak). |
| **Top Modules / dApps** | Aggregates interacted contracts, Move modules, and entry functions (`buildTopModulesBreakdown`) enriched with `knownAddresses` labels & `knownAddressBranding` icons. Displays 4 `StatTile` KPIs, top-6 visual percentage bar breakdown, and a clickable top-25 table linking to `/account/$addr` and `/account/$addr/modules/code/$module`. |
| **Top Counterparties** | Aggregates incoming/outgoing transfers and sender interactions (`buildTopCounterpartiesBreakdown`) excluding self and `0x1` framework, enriched lazily from chunked transfer activities. Displays 4 `StatTile` KPIs, visual bar breakdown, and a clickable top-25 table using `HashButton` (`resolveName={false}` to avoid ANS storms) alongside `knownAddresses` labels with incoming/outgoing counts, `% share`, and last-active date. |
| **Gas & Activity** | Aggregates daily gas spent (APT + Mainnet USD estimate via `useGetPrice`) and daily transaction volume (`buildGasAndActivitySeries`) with range selector (`30D` / `90D` / `365D` / calendar years), 4 `StatTile` KPIs (Total Gas Spent + Mainnet USD, Avg Gas/Tx, Transactions, Active Days), automatic fallback to transaction-level gas (`txGasSourceNotice`) for contract accounts whose callers pay gas, and 2 responsive `chart.js` bar charts themed for dark (`#0F0E0B`/`#171612`) and light (`#FFFFFF`/`#F4F5F7`) modes. |
| **States & i18n** | Loading skeletons (`HeatmapLoadingSkeleton`), empty `EmptyState`s, indexer-unavailable `EmptyState`, `ErrorState` with `refetch()` retry, and full translations (`tabs.account.analytics` and `accountAnalytics.*`) across all 31 shipped catalogs including RTL (`ar`, `he`, `ur`). |

---

## 8. Modules Sub-Route

**Route**: `/account/$address/modules/$splat` (also `/object/$address/modules/$splat`)

### FEAT-MODULES-001 — Sub-Tabs

| Sub-tab | URL segment | Content |
|---------|-------------|---------|
| Packages | `packages` | Package sidebar, `MovePackageManifest`, version-aware via ledger version. |
| Code | `code` | Module selector, `ModuleHeader` (entry fn count, bytecode size), source vs decompiled Move vs disassembly. Published source is gzip-decompressed from on-chain module source hex (`transformCode`). |
| Run | `run` | Wallet-connected entry function execution forms (type args, args, ANS address resolution, `useSubmitTransaction`). Disabled for historical versions. |
| View | `view` | View function calls via `view` API with result display/copy. Disabled for historical versions. |

### FEAT-MODULES-002 — Module Version Selector

| Aspect | Detail |
|--------|--------|
| **Behavior** | Historical ledger version selector. When viewing a historical version, Run and View tabs are disabled with tooltip. |

### FEAT-MODULES-003 — Module Diff View

| Aspect | Detail |
|--------|--------|
| **Condition** | Publish history has ≥ 2 versions. |
| **Display** | Side-by-side diff of module source between versions. Source is gzip-decompressed from on-chain module source hex (`transformCode`). |

### FEAT-MODULES-004 — Move Decompiler

| Aspect | Detail |
|--------|--------|
| **Technology** | Lazy-loaded WASM Move decompiler. |
| **Caching** | Decompilation results cached. |
| **Views** | Published source, decompiled Move, bytecode disassembly. |

### FEAT-MODULES-005 — Cross-Module Code Navigation

| Aspect | Detail |
|--------|--------|
| **Detection** | Regex matches `module::function` and `0x..::module::function` references in highlighted Move source. |
| **Injection** | `injectMoveCodeLinksInHighlightRows` wraps matches with `<span>` elements with `data-move-fn-link`, `role="link"`, keyboard accessibility (Enter/Space). |
| **Navigation** | Click: in-app navigate to `/account/<addr>/modules/code/<module>/<function>`. Cmd/Ctrl+click: open in new tab. |
| **SSR safety** | `sanitizeHljsAstForReactDom` normalizes highlight.js AST for React DOM compatibility. |

### FEAT-MODULES-006 — Function Argument Names

| Aspect | Detail |
|--------|--------|
| **Registry** | `app/data/functionArgumentNameOverrides/` — per-address/module/function argument name overrides. |
| **Resolution order** | Override registry → Move source extraction (ABI alignment, signer slots dropped) → positional fallback (`#0`, `#1`, ...). |
| **Display** | Named columns in Run/View forms and transaction argument tables. |

### FEAT-MODULES-007 — Default Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/account/$address/modules` → `/account/$address/modules/packages`. |

### FEAT-MODULES-008 — Missing package metadata and modules

| Aspect | Detail |
|--------|--------|
| **Data** | Packages/Code use `0x1::code::PackageRegistry`; Run/View also use `/accounts/{address}/modules`. |
| **Loading** | While package registry is pending, Packages and Code show a centered spinner instead of an empty “No Data” state. |
| **Registry fetch error** | Non-404 failures render `AccountError` (same pattern as other account resources). |
| **Empty registry (404)** | Missing `PackageRegistry` (HTTP 404) is treated as an empty package list (`isError` false), then explanatory copy: modules may still exist on chain; point users to the Code or Run/View tab and REST module endpoints as appropriate. |
| **No modules (404 on modules API)** | Run/View show **“No modules found”** (modules API 404) with explanatory copy. |
| **Modules route + account resources 404** | On `/account/.../modules/...` or `/object/.../modules/...`, a 404 from the account resources list does not show the layout **“Account Not Found”** banner so tab content can show the correct modules empty/error state. |
| **Diff mode** | Published-source diff waits on package queries (`isPending`) instead of treating empty package lists as loading forever; package query errors surface via `AccountError`. |

---

## 9. Validators List

**Route**: `/validators/$tab`

### FEAT-VALIDATORS-001 — Tabs

| Tab | URL | Content |
|-----|-----|---------|
| All Nodes | `/validators/all` | `ValidatorsTable` with all active validators. |
| Delegation Nodes | `/validators/delegation` | `EnhancedDelegationValidatorsTable`. |

### FEAT-VALIDATORS-002 — All Nodes Table

| Aspect | Detail |
|--------|--------|
| **Data** | GCS `validator_stats_v2.json` (mainnet/testnet) merged with on-chain `0x1::stake::ValidatorSet` for voting power. `useGetAccountResource` re-wraps the SDK `getAccountResource` inner payload into the REST `{ type, data }` envelope (`toMoveResource`); `readValidatorSet` also accepts the unwrapped payload so a missed wrap cannot empty the table. If the JSON is missing or empty, the table falls back to one row per active validator from the on-chain set (voting power; operator from each pool’s `0x1::stake::StakePool` when available; rewards / epoch perf / geo columns stay sparse until stats return). If the JSON is present but a row's `operator_address` is missing / unstandardizable / zero (`isOperatorAddressMissing`), the row's operator is patched from `0x1::stake::StakePool::operator_address` for just that pool so the operator column and avatar match on-chain state. Rows with a valid operator address are never overwritten. |
| **Columns** | Staking pool address, operator address, voting power (sortable), rewards performance %, last epoch performance, location (city, country). |
| **Sorting** | Filters zero voting power by default. |
| **Loading** | While `0x1::stake::ValidatorSet` is still in flight, All Nodes (and the devnet table) show a progress spinner with "Loading validators..." instead of an empty table. |
| **Mobile** | Card layout. |

### FEAT-VALIDATORS-003 — Delegation Table

| Aspect | Detail |
|--------|--------|
| **Columns** | Status, commission, delegator count, rewards earned, delegated amount. |
| **Wallet-aware** | "My deposit" column when wallet connected (`DEFAULT_COLUMNS` vs `COLUMNS_WITHOUT_WALLET_CONNECTION`). |
| **Virtualization** | Uses `VirtualizedTableBody`. |
| **Loading independence** | Table render is **not** gated on per-wallet deposit data: connecting a wallet must not delay or block the validator list. `getBatchUserStakes` first asks the indexer (`delegator_distinct_pool`) which pools the wallet has any position in, then issues `0x1::delegation_pool::get_stake` view calls only for that small subset in parallel, defaulting all other rows to `0`. If the indexer call fails, every row defaults to `0` so the list still renders. Initial list loading **is** gated on ValidatorSet (and the existing commission / delegator-count batch queries) and shows the "Loading validators..." spinner until those finish. |
| **Rewards earned** | `apt_rewards_distributed` is already denominated in APT. Rewards cells format the value with locale-aware decimal grouping (two fractional digits) and an `APT` suffix; they must not pass decimal strings through `APTCurrencyValue` with `decimals={0}` (integer octa path / `BigInt`). |

### FEAT-VALIDATORS-004 — Validators Map

| Aspect | Detail |
|--------|--------|
| **Condition** | Mainnet only. |
| **Technology** | `react-simple-maps` (`ComposableMap`), client-only dynamic import. |
| **Toggle** | By City / By Country grouping. |
| **Markers** | Circle size scales with node count; country mode shows city breakdown in tooltip. |
| **Metrics** | `MapMetrics` beside/below map (epoch via `useGetEpochTime`, validator count, etc.). |

### FEAT-VALIDATORS-005 — Out-of-Commission Banner

| Aspect | Detail |
|--------|--------|
| **Display** | `OutOfCommissionPoolsBanner` at top of validators page. |

### FEAT-VALIDATORS-006 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/validators` → `/validators/all`. `/validators-enhanced` → `/validators/all`. `/validators-enhanced/$tab` → `/validators/$tab` (`enhanced_delegation` rewritten to `delegation`). `/validators/enhanced_delegation` → `/validators/delegation`. |

### FEAT-VALIDATORS-007 — Epoch Display

| Aspect | Detail |
|--------|--------|
| **Data** | `useGetEpochTime` — reads `0x1` reconfiguration / block resources for epoch number, interval, and time. Same SDK `{ type, data }` wrap / `moveResourceData` path as ValidatorSet so a missing `.data` envelope cannot leave the epoch bar stuck on skeleton. |
| **Display** | `IntervalBar` component with `EPOCH` mode showing hours/minutes/seconds countdown. Tooltip on completion: "Please refresh the page." |

---

## 10. Validator Detail (Delegatory)

**Route**: `/validator/$address`

### FEAT-VALDEL-001 — Validator Info

| Aspect | Detail |
|--------|--------|
| **Data** | `0x1::stake::StakePool` is required to show the page. `useGetValidators` and the indexer delegation-pool list enrich performance stats when they have a matching row. If those lists are empty (ValidatorSet still loading, stats merge returns no rows, indexer 429), the page still renders from the StakePool resource (operator, active stake) instead of a blank main area. Pool addresses are compared after `tryStandardizeAddress` so short/long forms match. StakePool fields are read via `moveResourceData` so both the REST `{ type, data }` envelope and the SDK-unwrapped payload work. `getLockedUtilSecs` must not throw when `resource.data` is missing; Next Unlock uses `locked_until_secs` from either shape. |
| **Display** | `ValidatorTitle`, `ValidatorDetailCard` (operator, performance, delegation state, time bars via `IntervalBar` with `UNLOCK_COUNTDOWN` mode). |
| **Loading** | While the StakePool resource is in flight, the page shows title + placeholder skeletons (not an empty main area). |
| **Errors** | Invalid address → Invalid Input. Missing StakePool (404) → Validator Not Found. Other resource errors use the existing `AccountError` states. |

### FEAT-VALDEL-002 — Commission Change Banner

| Aspect | Detail |
|--------|--------|
| **Condition** | Pending commission change detected. |
| **Display** | Banner with commission change details. |

### FEAT-VALDEL-003 — Staking Bar & Operations

| Aspect | Detail |
|--------|--------|
| **Display** | `ValidatorStakingBar` with metrics + "Stake" CTA. |
| **Operations** | `add_stake`, `unlock`, `reactivate_stake`, `withdraw` via `0x1::delegation_pool`. |
| **Dialog** | `StakeOperationDialog` with amount validation (`useAmountInput`, `getStakeOperationAPTRequirement`), wallet integration. |
| **Mobile** | The "Stake" CTA is rendered in **both** layouts — full width below the metrics on mobile, inline on desktop. Dialogs are usable on narrow screens: `StyledDialog` is `fullWidth` with responsive margins, quick-amount buttons wrap, and the amount field requests a numeric keyboard (`inputMode="decimal"`). |

### FEAT-VALDEL-004 — My Deposits

| Aspect | Detail |
|--------|--------|
| **Condition** | Wallet connected. |
| **Display** | `MyDepositsSection` showing user's staked amounts and available operations. Desktop renders the table (`AMOUNT`, `STATUS`, `REWARD EARNED`, `ACTIONS`). |
| **Mobile** | Below the `md` breakpoint each deposit renders as a card (amount + status chip, reward earned row, full-width action button). The action button must be present on mobile: `UNSTAKE` / `RESTAKE` / `WITHDRAW` (label from `getStakeOperationLabel`) opens the same `StakeOperationDialog`, or `WalletConnectionDialog` when no wallet is connected. |
| **Reward math** | Reward/principal estimation replays delegated staking activities in `(transaction_version, event_index)` order and keeps indexer `amount` values in `bigint` form so balances above JavaScript `Number.MAX_SAFE_INTEGER` do not lose precision. |

---

## 11. Coins / Fungible Assets List

**Route**: `/coins`

### FEAT-COINS-001 — Asset Directory

| Aspect | Detail |
|--------|--------|
| **Display** | Sortable table of coins and fungible assets. Virtualized. Desktop body scrolls inside a max-height container (`min(70vh, 720px)`) so the virtualizer has a stable scroll element. |
| **Filters** | Verified / Recognized / All and optional “Show Emojicoins” toggle; search by name, symbol, or address. |
| **Recognized mainnet assets** | Hardcoded metadata includes the NEAR Intents fungible assets ZEC, XRP, ETH, LINK, UNI, AAVE, DOGE, LTC, and SOL with on-chain names, symbols, and decimals, even without Panora. They receive Recognized status unless a higher-priority verification applies. Near WBTC (`NBTC`) remains Labs Verified. |
| **Market data** | On mainnet, CoinGecko market data merged when `coinGeckoId` available (see FEAT-DATA-001). Panora price fallback. |
| **States** | Loading, error, and empty states handled. |

---

## 12. Coin Detail

**Route**: `/coin/$struct/$tab`

### FEAT-COIN-001 — Tabs

| Condition | Tabs |
|-----------|------|
| GraphQL on | info, holders, transactions |
| GraphQL off | info |

### FEAT-COIN-002 — Coin Info

| Aspect | Detail |
|--------|--------|
| **Data** | `CoinInfo` resource, supply limit, paired FA via `useGetCoinPairedFa`. |
| **Display** | Coin name, symbol, decimals, supply, paired fungible asset link. |
| **Confidential supply** | When a paired FA metadata address is known (on-chain `paired_metadata` or Panora `faAddress` for this coin type), **Confidential supply (pool)** shows `0x1::confidential_asset::get_total_confidential_supply` (public aggregate in the protocol pool). |

### FEAT-COIN-003 — Verification Banner

| Aspect | Detail |
|--------|--------|
| **Levels** | Native Token, Labs Verified, Community Verified → green alert. Recognized → warning "recognized but not fully verified". Unrecognized → warning "not verified" + "Get Verified" link to `/verification`. |
| **Data** | `VerifiedCell` logic using Panora/coin list + FA pairing. |

### FEAT-COIN-004 — Holders Tab

| Aspect | Detail |
|--------|--------|
| **Data** | Top holders via indexer. |
| **Table** | Address, balance, percentage columns. |

### FEAT-COIN-005 — Transactions Tab

| Aspect | Detail |
|--------|--------|
| **Data** | Coin activity history via indexer. |

### FEAT-COIN-006 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/coin/$struct` → `/coin/$struct/info`. |

---

## 13. Fungible Asset Detail

**Route**: `/fungible_asset/$address/$tab`

### FEAT-FA-001 — Tabs

| Condition | Tabs |
|-----------|------|
| GraphQL on | info, holders, transactions |
| GraphQL off | info |

### FEAT-FA-002 — Asset Info

| Aspect | Detail |
|--------|--------|
| **Data** | FA metadata, supply, paired coin via `useGetFaPairedCoin`. |
| **Display** | Name, symbol, decimals, supply, icon, paired coin link. |
| **Confidential supply** | **Confidential supply (pool)** — `0x1::confidential_asset::get_total_confidential_supply` for this metadata object (public aggregate). |
| **Dispatchable indicator** | When the FA metadata object owns a `0x1::fungible_asset::DispatchFunctionStore` resource (custom withdraw/deposit/derived_balance dispatch functions registered), a **Properties** row renders a "Dispatchable" chip plus one source link per registered hook. Each link uses the parsed `FunctionInfo` (`module_address`, `module_name`, `function_name`) and points at `/account/{module_address}/modules/code/{module_name}` so operators can jump straight to the issuer's Move source. The optional `derived_supply` hook is read from the separate `0x1::fungible_asset::DeriveSupply` resource and rendered the same way. No chip is shown when `DispatchFunctionStore` is absent. Mint / burn / freeze chips were intentionally removed. |

### FEAT-FA-003 — Verification Banner

| Aspect | Detail |
|--------|--------|
| **Display** | Same verification banner levels as Coin pages (FEAT-COIN-003). |

### FEAT-FA-004 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/fungible_asset/$address` → `/fungible_asset/$address/info`. |

---

## 14. Token / NFT Detail

**Route**: `/token/$tokenId/$tab`

### FEAT-TOKEN-001 — Tabs

| Tab | Content |
|-----|---------|
| `overview` | Name, owners, collection, creator, metadata URI, image preview, properties, supply. |
| `activities` | Transaction history for the token. |

### FEAT-TOKEN-002 — Overview

| Aspect | Detail |
|--------|--------|
| **Metadata** | Name, collection name, creator address, collection ID, token ID. |
| **Image** | Fetches metadata JSON to resolve image URL (including `ipfs://` → gateway URL support). Loading states. |
| **Properties** | `token_properties` JSON display. |
| **Stats** | Largest property version (v1), supply, max supply, last transaction. |
| **Token standard** | v1 vs v2 differences in displayed fields. |

### FEAT-TOKEN-003 — Activities Tab

| Aspect | Detail |
|--------|--------|
| **Columns** | Transaction version (linked), type, from, to, property version, amount. |
| **Pagination** | `?page=`, 20 per page. |

### FEAT-TOKEN-004 — Legacy URL Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | Numeric `$tab` → treated as old property-version URL → redirect to `overview` with `propertyVersion` in search. |

### FEAT-TOKEN-005 — Default Tab Redirect

| Aspect | Detail |
|--------|--------|
| **Behavior** | `/token/$tokenId` → `/token/$tokenId/overview`. Preserves `propertyVersion` search param. |

---

## 15. Analytics

**Route**: `/analytics`

### FEAT-ANALYTICS-001 — Mainnet Gate

| Aspect | Detail |
|--------|--------|
| **Behavior** | Analytics page only renders charts on mainnet. Other networks show "Analytics are available for Mainnet only." |

### FEAT-ANALYTICS-002 — Charts

| Chart | Data Field |
|-------|------------|
| Daily User Transactions | `daily_user_transactions` |
| Daily Peak TPS | `daily_max_tps_15_blocks` |
| Monthly Active Users | `mau_signers` |
| Daily Active Users | `daily_active_users` |
| Daily New Accounts | `daily_new_accounts_created` |
| Daily Deployed Contracts | `daily_deployed_contracts` |
| Daily Contract Deployers | `daily_contract_deployers` |
| Daily Gas Consumption | `daily_gas_from_user_transactions` |
| Daily Avg Gas Unit Price | `daily_average_gas_unit_price` |
| Daily Block Gap | `daily_block_gap` |

**Display note**: The Daily Block Gap chart is shown in milliseconds and preserves decimal-scale y-axis labels when adjacent medians fall within the same whole-millisecond range.

**Load states**: While the analytics dataset is loading, a skeleton grid mirrors the chart layout (no failure copy during load). If the dataset request fails, an error alert (`pages.analytics.dataUnavailableTitle/Body`) with a Retry button (`refetch`) replaces the charts — failed loads are never silently blank. Exposed via `useGetAnalyticsDataStatus` (shares the cached query with `useGetAnalyticsData`).

### FEAT-ANALYTICS-003 — Date Range

| Aspect | Detail |
|--------|--------|
| **Options** | 7 days, 30 days via `ChartRangeDaysSelect`. |

### FEAT-ANALYTICS-004 — Network Info Strip

| Metric | Source |
|--------|--------|
| Total Supply | `useGetCoinSupplyLimit` |
| Total Stake | On-chain |
| TPS (current + peak 30d) | `useGetTPS` / `useGetPeakTPS` (mainnet peak from analytics JSON) |
| Active Nodes | Live chain hook |

### FEAT-ANALYTICS-005 — Data Source

| Aspect | Detail |
|--------|--------|
| **URL** | GCS `chain_stats_v2.json` with cache version busting. |
| **Caching** | React Query: stale 10min, GC 1h, 1 retry. |

---

## 16. Verification

**Route**: `/verification`

### FEAT-VERIFY-001 — Static Content

| Aspect | Detail |
|--------|--------|
| **Display** | Article-style instructions for Panora and Labs verification. No interactive chain queries. |

---

## 17. Wallet Integration

### FEAT-WALLET-001 — Connect / Disconnect

| Aspect | Detail |
|--------|--------|
| **Package** | `@aptos-labs/wallet-adapter-react`, loaded on demand. Components read wallet state through `useWallet` from `app/context/wallet-adapter`, never from the package, because the package bundles the full ts-sdk `Aptos` client (keyless, Poseidon; ~500 kB gzip). |
| **Lazy loading** | `WalletAdapterProvider` mounts `AptosWalletAdapterProvider` beside the app tree (not around it) only after Connect Wallet is clicked, or right after hydration when `localStorage.AptosWalletName` is set. Until then `useWallet()` reports a disconnected wallet and its signing methods reject. `WalletModel` is a lazy chunk; it shows a spinner until the adapter reports state, and re-provides that state to the adapter's `WalletItem`s. |
| **UI** | `WalletConnector` → `WalletButton` → `WalletModel` / `WalletMenu`. |
| **Auto-connect** | Enabled. A previously connected wallet (`AptosWalletName` in localStorage) loads the adapter right after hydration so it reconnects. |
| **Network sync** | Wallet network synced to `useNetworkName()`. Hidden networks → `"local"` for adapter compatibility. |
| **Aptos Connect** | Supports Aptos Connect dApp ID. |
| **Wallet sorting** | Petra sorted first via `sortPetraFirst`. |

### FEAT-WALLET-002 — Transaction Submission

| Aspect | Detail |
|--------|--------|
| **Hook** | `useSubmitTransaction`. |
| **Validation** | Enforces wallet network matches explorer network (exceptions: Google Aptos Connect; for **non-Petra** wallets, wallet `custom` with a **loopback** REST URL is treated as compatible with explorer **local**). |
| **Flow** | Signs via wallet adapter, confirms via explorer's Aptos client polling. |

### FEAT-WALLET-003 — Account Navigation

| Aspect | Detail |
|--------|--------|
| **Behavior** | On connect, navigates to connected account page. |
| **GTM event** | `walletConnection` event with `walletAddress`, `walletName`, `network`. |

---

## 18. Settings

### FEAT-SETTINGS-001 — Settings Page

| Aspect | Detail |
|--------|--------|
| **Route** | `/settings` — dedicated full-page settings (replaced the former header popup dialog). |
| **Navigation** | Header gear icon and mobile nav "Settings" item link to `/settings`. Rate Limit Drawer "Set API key override" button also links there. |
| **API key overrides** | One optional masked geomi.dev API key field per network (mainnet, testnet, devnet, decibel, shelbynet, local); shared show/hide toggle for all fields. Empty network uses the build default key (if any). Keys are sent as `Authorization: Bearer <key>` (Geomi + TS SDK `API_KEY`). A custom `api-key` header is ignored by the gateway. Geomi `AG-*` client keys also require a matching browser Origin. An info icon next to the section title opens a popover explaining that a personal key provides a dedicated rate limit (useful for heavy use or after HTTP 429) and links to geomi.dev. |
| **Migration** | Previously saved single-key settings load as the same key applied to every network until the user saves again. |
| **Persistence** | "Remember on this device" → localStorage, cross-tab sync via `storage` events. Non-API-key preferences (decompilation, local timestamps, language) persist to dedicated localStorage keys (`aptos-explorer-enable-decompilation`, `aptos-explorer-local-timestamps`, `aptos-explorer-locale`); those keys are included in the same cross-tab listener. |
| **On save** | Clears cached SDK clients (`clearCachedV2Clients`, `clearCachedSearchClients`), invalidates all React Query queries, invalidates router. If non-empty API key saved, fires `emitApiKeySaved()` to dismiss rate-limit drawer (see FEAT-RATELIMIT-001). |

### FEAT-SETTINGS-002 — Decompilation Opt-In

| Aspect | Detail |
|--------|--------|
| **Toggle** | "Move Bytecode Decompilation" switch on the Settings page. Disabled by default. |
| **Disclaimer** | Warning alert explaining decompiled output may not match original source; user must acknowledge that output is as-is and they accept responsibility for use. |
| **Gating** | When disabled, "Decompiled" and "Disassembly" view buttons are hidden on module code pages, script bytecode decompiler, and module diff view. Only "Published Source" and "ABI" remain visible. |
| **Persistence** | Stored in `enableDecompilation` field of `ExplorerClientSettings` in localStorage. |

### FEAT-SETTINGS-003 — Language Preference

| Aspect | Detail |
|--------|--------|
| **Control** | A globe control with a short code (`LanguageSelect`) in the header toolbar next to the network selector on every viewport. The code is `AUTO` while the preference is browser default, otherwise the resolved catalog short code. Compact chrome (below `lg`, or `lg+` when translated labels overflow) also keeps a Language item in `HeaderOverflowMenu` (current native name as secondary text) that opens the same list. `/settings` keeps a labeled **Display language** select. All three apply immediately. Options: **Browser default** (`auto`, short code `AUTO`) or a registered catalog. Shipped catalogs: English (`en`), Simplified Chinese (`zh`), Traditional Chinese (`zh-Hant`), Filipino (`fil`), Spanish (`es`), French (`fr`), German (`de`), Japanese (`ja`), Korean (`ko`), Russian (`ru`), Brazilian Portuguese (`pt`), European Portuguese (`pt-PT`), Arabic (`ar`, RTL), Hindi (`hi`), Thai (`th`), Indonesian (`id`), Vietnamese (`vi`), Turkish (`tr`), Bengali (`bn`), Swahili (`sw`), Italian (`it`), Malay (`ms`), Tamil (`ta`), Ukrainian (`uk`), Dutch (`nl`), Polish (`pl`), Hebrew (`he`, RTL), Urdu (`ur`, RTL), Hausa (`ha`), Zulu (`zu`), and Amharic (`am`). |
| **Picker order** | **Browser default**, then English, then remaining catalogs alphabetically by native name (`LANGUAGE_PICKER_LOCALES`, `en` collation, base sensitivity). Shared endonym prefixes stay adjacent (Portuguese, Bahasa, Simplified/Traditional Chinese). Rows show the native name plus `localeShortLabel` (`EN`, `FR`, `简`, `BR`, `PT`), not country flags (languages are not countries; several catalogs have no single accurate flag). The Browser default row shows the same style of code: `AUTO`. The closed Settings control shows the native name only (Browser default stays the translated label, without `AUTO`). `SUPPORTED_LOCALES` stays registration order. |
| **Scope** | Chrome (header, nav, footer, skip link, search placeholder/helper/type chips), settings copy, the in-app user guide, and remaining explorer UI copy (tabs, field labels, tables, errors, entity titles, and related chrome) are translated in every shipped catalog. Remaining explorer UI copy lives in the English catalogs; every non-English shipped locale (`FULL_UI_LOCALES`) includes those keys. On-chain identifiers stay untranslated. Missing keys still fall back to English at runtime. |
| **Resolution** | Explicit catalog wins (case-insensitive). `auto` maps `navigator.languages` tags onto `SUPPORTED_LOCALES`, including `tl`→`fil`, `iw`→`he`, `zh-CN`/`zh-Hans`→`zh`, `zh-Hant`/`zh-TW`/`zh-HK`/`zh-MO`→`zh-Hant`, `pt-BR`→`pt`, and `pt-PT` plus lusophone African regions (`pt-AO`, `pt-MZ`, `pt-CV`, `pt-GW`, `pt-ST`)→`pt-PT`. |
| **Persistence** | `localePreference` on `ExplorerClientSettings`, stored in `aptos-explorer-locale` localStorage independently of API keys. The header globe control, overflow-menu language item, and Settings language select write this immediately; they do not wait for Settings **Save**. Reloads and new tabs read that key; other open tabs pick it up via `storage` events. |
| **Document language** | SSR `html lang="en"`; after hydration `document.documentElement.lang` / `dir` follow the resolved locale. |

### FEAT-SETTINGS-004 — Timestamp time zone

| Aspect | Detail |
|--------|--------|
| **Toggle** | "Timestamps" switch on the Settings page. Off by default (UTC). |
| **Behavior** | Off: chain timestamps stay in UTC, including the short zone label on full timestamps. On: after hydration, transaction, block, module-version, release, and multisig timestamps use the browser time zone. Full timestamps (tables, overviews, module versions) include the short zone name. Shorter date-times (releases and some multisig rows) shift the clock without a zone abbreviation, because `dateStyle` cannot be combined with `timeZoneName`. The first server and client render stay UTC so hydration matches; the clock updates after mount. |
| **Unchanged** | CSV export keeps the fixed UTC `MM/DD/YY HH:mm:ss.SSS UTC` string. Copy on a timestamp writes the raw chain value, not the formatted clock. Analytics chart day labels stay on the UTC calendar date. Relative ages ("3 minutes ago") are unchanged. |
| **Preview** | After mount, Settings shows the browser time zone name and an example of the draft choice. Save applies it with the other settings. |
| **Persistence** | `displayLocalTimestamps` on `ExplorerClientSettings`, stored in `aptos-explorer-local-timestamps` independently of API keys. Other tabs reload it through the settings `storage` listener. |

---

## 19. Theme / Color Mode

### FEAT-THEME-001 — Light / Dark Mode

| Aspect | Detail |
|--------|--------|
| **Toggle** | When desktop chrome fits (`lg+` and no overflow), a dedicated sun/moon `IconButton` (`ColorModeToggleButton`) in the header toolbar next to Settings. When compact, the same action appears as a "Switch to light/dark mode" `MenuItem` inside `HeaderOverflowMenu` (the hamburger nav menu). |
| **Persistence** | Cookie (`COLOR_MODE_COOKIE`) + system preference detection. |
| **Implementation** | MUI `ThemeProvider` via `ProvideColorMode`. |
| **Light theme** | Crisp white app background and cards/tables (`#FFFFFF`), neutral gray hairline borders (`#DCE0E6` / `#BFC6D0`), clean neutral off-white table headers, inset surfaces, and framed header controls (`#F4F5F7`), charcoal ink text & primary CTA (`#111827`), and petrol blue links (`#1F5478`). |
| **Dark theme** | Obsidian canvas (`#0F0E0B`), layered ink/coal surfaces (`#171612` / `#21201C`), translucent ivory hairlines (`rgba(249,249,240,0.14)`), and baby-blue (`#BADBEE`) accents. |
| **WCAG** | Semantic colors tuned for WCAG 2.1 AA contrast (regression tested in `aptosBrandColors.a11y.test.ts`). |
| **Typography** | IBM Plex Sans (UI), light `300`-weight IBM Plex Serif (display headings `h1`–`h3`), IBM Plex Mono (data/code/table headers/kickers). |

---

## 20. Network Selection

### FEAT-NETWORK-001 — Network Selector

| Aspect | Detail |
|--------|--------|
| **Param** | `?network=` in URL. |
| **Behavior** | Navigate to same path with new network param, `replace: true`. |
| **Visible control** | Header Select on every viewport (desktop, compact, installed PWA). A status dot (mainnet/testnet/devnet/other) sits in the closed control so the current chain is scannable. Tooltip uses **Select Network** on the closed control only — it is hidden while the menu is open so it cannot cover **Mainnet**. |
| **Mobile** | The header Select menu uses `disableScrollLock` so the dropdown opens on phone browsers instead of being dismissed by MUI's body scroll-lock. Compact width is capped so the language control stays on-screen. |
| **Visible networks** | mainnet, testnet, devnet + localnet (`local`) shown separately. |
| **Hidden networks** | `decibel`, `shelbynet` — in `networks` map but filtered from dropdown. Wallet adapter sees them as `"local"`. |
| **Persistence** | Cookie fallback when no URL param. SSR special-cases `local`. |
| **Sync** | All data hooks read network from URL/global config. Client cache is per-network. |

### FEAT-NETWORK-002 — Network Preserved on Navigation

| Aspect | Detail |
|--------|--------|
| **Behavior** | Custom `Link` and `useNavigate` from `app/routing.tsx` merge current `network` into `search` on every navigation. `useSearchParams` and `useAugmentToWithGlobalSearchParams` also preserve it. |

---

## 21. Routing & Navigation

### FEAT-ROUTING-001 — File-Based Routes

| Aspect | Detail |
|--------|--------|
| **System** | TanStack Router file-based routing (30 route files). Dot segments = path segments. |
| **Generated tree** | `app/routeTree.gen.ts` — never edit by hand. |
| **Regeneration** | `pnpm routes:generate` (auto via pre-scripts). |

### FEAT-ROUTING-002 — Legacy URL Redirects

| Aspect | Detail |
|--------|--------|
| **Hash-based tabs** | `useHashToPathRedirect` in root layout. |
| **Old hostnames** | `useOldUrlRedirect` in root layout. |
| **Query param tabs** | `?tab=` → `/$tab` in account/object/coin/FA/block/txn routes. |
| **Validators-enhanced** | `/validators-enhanced` → `/validators/all`; `/validators-enhanced/$tab` → `/validators/$tab` (`enhanced_delegation` rewritten to `delegation`). `/validators/enhanced_delegation` → `/validators/delegation`. |

### FEAT-ROUTING-003 — Entity Path Helpers

| Aspect | Detail |
|--------|--------|
| **Functions** | `buildPath` / `parsePath` for `account`, `txn`, `block`, etc. entity prefixes. |
| **Splat parsing** | `pathSplatToSegments` normalizes TanStack Router's `_splat` catch-all into path segments (handles strings, arrays, null). |

### FEAT-ROUTING-004 — Scroll Restoration

| Aspect | Detail |
|--------|--------|
| **Behavior** | Router-level scroll restoration on navigation. |

### FEAT-ROUTING-005 — Preloading & SSR Query Hydration

| Aspect | Detail |
|--------|--------|
| **Behavior** | Hover/intent preloading (`defaultPreload`) is disabled (`false`) to prevent pointer sweeps across dense tables from firing bursts of upstream RPC/GraphQL prefetches and 404 probes. |
| **Data** | Route `loader` functions prefetch non-blockingly on actual navigation (tab-aware on account/object pages; guarded to no-op during SSR). Awaited SSR loaders (such as `/block/$height/$tab` via `loadBlockPageData`) dehydrate settled, strictly JSON-serializable `QueryClient` entries via TanStack Router's `dehydrate` / `hydrate` hooks so the client `QueryClient` hydrates without duplicate fetches on mount. |

---

## 22. Error Handling

### FEAT-ERROR-001 — Error Boundary

| Aspect | Detail |
|--------|--------|
| **Chunk errors** | `isModuleFetchError` detection → "Update Available" card with Refresh + native home link (avoids router if broken). |
| **General errors** | "Something went wrong" + error message, dev-only stack trace, Try Again (if `reset` provided), Go Home. |

### FEAT-ERROR-002 — Not Found

| Aspect | Detail |
|--------|--------|
| **Display** | 404 page with Go Home link. |

### FEAT-ERROR-003 — Suspense Fallback

| Aspect | Detail |
|--------|--------|
| **Behavior** | Root wraps `<Outlet />` in `<Suspense fallback={<Fallback />}>`. |

---

## 23. Rate Limiting

### FEAT-RATELIMIT-001 — Rate Limit Drawer

| Aspect | Detail |
|--------|--------|
| **Trigger** | HTTP 429 or "Too Many Requests" error detected in API client, queries, or router error handler via `emitRateLimit()`. |
| **Display** | Persistent bottom `Drawer` (non-blocking) informing user of rate limit, offering "Set API key override" button (opens Settings) or wait ~5 minutes. Link to geomi.dev for key. |
| **Auto-clear** | Rate limit state auto-clears after 5 minutes (`RATE_LIMIT_WINDOW_MS`). |
| **Dismiss** | Close icon dismisses drawer while timer continues. |
| **API key grace** | On saving an API key in Settings, rate-limit state clears and new 429 handling is suppressed for 10 seconds (`API_KEY_GRACE_MS`) to prevent stale in-flight 429s from re-triggering. |

### FEAT-RATELIMIT-002 — Client-Side Throttling

| Aspect | Detail |
|--------|--------|
| **Mechanism** | Token-bucket per-endpoint queue with retry + exponential backoff in `app/utils/rateLimiter.ts`. |
| **Per-feature handling** | Account transactions GraphQL path: retry + backoff + user message. CoinGecko: batching (250/request) + 1500ms inter-batch delay + 429 handling. |

### FEAT-RATELIMIT-003 — API Error Classification

| Aspect | Detail |
|--------|--------|
| **Hook** | `withResponseError` in `app/api/client.ts`. |
| **Mappings** | 429 → `TOO_MANY_REQUESTS` + `emitRateLimit()`; 404 → `NOT_FOUND`; 400 → `INVALID_INPUT`; Error with "too many requests" → rate limit; other → `UNHANDLED`. |

### FEAT-RATELIMIT-004 — Aptos API Gateway key attachment

| Aspect | Detail |
|--------|--------|
| **Header** | Requests to Aptos Labs API Gateway send `Authorization: Bearer <key>` (Geomi docs and `@aptos-labs/ts-sdk` `clientConfig.API_KEY`). A custom `api-key` header is ignored: the call still 200s as anonymous, Geomi attributes no CUs to the key, and 429s are the shared IP bucket. |
| **Client keys** | `VITE_APTOS_<NETWORK>_API_KEY` is inlined at **build** time. Geomi `AG-*` client keys require a browser `Origin` that matches the origin registered on the key. Missing Origin (Node SSR) → 401 "Origin header is required". Wrong Origin → 401 "Origin header does not match expected value". |
| **Server keys** | `APTOS_<NETWORK>_API_KEY` is read at SSR **runtime** via `readProcessEnv` (`process["env"]`) so Vite cannot replace `process.env` with a build-time empty object. Prefer Geomi server keys (`aptoslabs_…`) that do not require Origin. |
| **429 diagnosis** | Body `Per anonymous IP rate limit exceeded` → no key accepted. Body `Per application per IP rate limit exceeded` → a client key was used and that key's per-IP quota was hit. |
| **Vercel production** | `pnpm build` with `VERCEL_ENV=production` throws if `VITE_APTOS_{MAINNET,TESTNET,DEVNET}_API_KEY` are unset, so a production client bundle cannot ship into the anonymous bucket. Preview (`VERCEL_ENV=preview`) still suppresses keys (FEAT-FLAGS-004). |
| **Drawer copy** | The rate-limit drawer (FEAT-RATELIMIT-001) names both Geomi 429 phrasings so operators can tell anonymous vs per-key limits. |

---

## 24. SEO / LLM Accessibility

### FEAT-SEO-001 — Page Metadata

| Aspect | Detail |
|--------|--------|
| **Hook** | `usePageMetadata` sets title, description, canonical URL, JSON-LD structured data per page type. |
| **JSON-LD types** | `WebSite` (home with `SearchAction`), `Article`, `WebPage`, `CollectionPage`, entity-specific schemas. |
| **JSON-LD serialization** | Escape `<` as `\u003c` in the serialized JSON before embedding it in HTML. Search text and other metadata remain intact when the JSON is parsed. |
| **Search action** | `/?search={search_term_string}`. |

### FEAT-SEO-002 — LLM Documentation

| File | Purpose |
|------|---------|
| `public/llms.txt` | Short LLM reference (llmstxt.org standard). |
| `public/llms-full.txt` | Full reference with API docs and examples. |
| `public/robots.txt` | Bot crawl rules including named AI crawlers. |
| `public/sitemap.xml` | Static URL list for crawlers. |

### FEAT-SEO-003 — Drift Tests

| Aspect | Detail |
|--------|--------|
| **Test** | `app/utils/llmsRouteCoverage.test.ts` ensures `llms.txt` / `llms-full.txt` cover all core path snippets. |

### FEAT-SEO-004 — Agent Discovery Surfaces

Machine-readable metadata for autonomous agents and AI crawlers, layered on
top of the HTML site.

| Aspect | Detail |
|--------|--------|
| **Link headers (RFC 8288)** | `app/ssr.tsx` attaches `Link` + `Vary: Accept` on every TanStack Start function response (`attachAgentDiscoveryHeaders`). `vercel.json` sets the same `Link` values on `/` and `/(.*)` for **static** assets (Vercel header rules do not always apply to SSR function responses). Advertised: `</.well-known/api-catalog>`, `</.well-known/agent-skills/index.json>`, `</.well-known/mcp/server-card.json>`, `</.well-known/agent-card.json>`, `</.well-known/oauth-protected-resource>`, `</llms.txt>`, `</llms-full.txt>`, `</auth.md>`, `</sitemap.xml>`. |
| **Production HTML** | SSR from `app/routes/__root.tsx` (`<HeadContent />` for metadata, `<Scripts />` for hashed client assets). The repository has **no root `index.html`**, and `vite.config.ts` passes `renderer: false` to `nitro()` — otherwise Nitro adopts a root `index.html` as `renderer.template`, mounts `renderer-template` on `/**`, and never installs the `ssr-renderer` handler, so every response is that raw HTML file. `vercel.json` sets `"framework": "tanstack-start"` and `"buildCommand": "pnpm build"` with no `outputDirectory`, so Vercel consumes Nitro’s `.vercel/output` Build Output API. |
| **API catalog (RFC 9727)** | `public/.well-known/api-catalog` served as `application/linkset+json`. Lists upstream Aptos fullnode REST APIs (mainnet/testnet/devnet), **archive** REST APIs (mainnet/testnet), the indexer GraphQL API, and the explorer itself, with `service-desc`, `service-doc`, and `status` links. |
| **Agent Skills index** | `public/.well-known/agent-skills/index.json` conforms to cloudflare/agent-skills-discovery-rfc v0.2.0. Publishes `aptos-explorer-urls` and `aptos-explorer-search` skills, each with a SHA-256 `digest`. Regenerate via `node scripts/update-agent-skills-index.mjs`. |
| **MCP Server Card** | `public/.well-known/mcp/server-card.json` publishes a draft SEP-1649 / SEP-2127 MCP Server Card with `serverInfo`, a WebMCP transport endpoint, read-only tool capabilities, and the currently exposed browser WebMCP navigation tools. Served as `application/json` with CORS enabled for agent discovery. |
| **A2A Agent Card** | `public/.well-known/agent-card.json` publishes name, version, `supportedInterfaces`, capabilities, and skills aligned with the WebMCP navigation tools. Describes HTTPS GET / markdown / WebMCP interaction; it does **not** claim an A2A JSON-RPC task endpoint. |
| **auth.md** | `public/auth.md` (H1 contains `auth.md`). Documents that the explorer is a public read-only site: no agent registration, no OAuth Authorization Server, no `POST /agent/auth`. |
| **OAuth Protected Resource (RFC 9728)** | `public/.well-known/oauth-protected-resource` with `resource` = `https://explorer.aptoslabs.com/`, empty `authorization_servers`, and `resource_documentation` pointing at `/auth.md`. There is **no** `/.well-known/oauth-authorization-server` / OpenID configuration — inventing token endpoints would be misleading. |
| **Content Signals** | `public/robots.txt` declares `Content-Signal: ai-train=no, search=yes, ai-input=yes` at the top of the file and inside every AI-crawler `User-agent` group (contentsignals.org / draft-romm-aipref-contentsignals). |
| **Markdown negotiation** | The SSR **outer** `fetch` in `app/ssr.tsx` (via `negotiateMarkdownRequest`) runs **before** TanStack Start's HTML-only Accept gate, which otherwise returns HTTP 406 JSON for `Accept: text/markdown`. Homepage serves bundled `public/llms.txt`; other HTML routes serve a short path stub. Both prepend an `agent:` YAML front-matter block advertising `/.well-known/search?q={query}`. Headers: `Content-Type: text/markdown`, `Vary: Accept`, `X-Markdown-Source`, `X-Markdown-Tokens`. Helper: `app/utils/acceptMarkdown.ts` (`prefersMarkdown`). |
| **Search for Agents** | The SSR **outer** `fetch` in `app/ssr.tsx` (via `handleAgentSearchRequest` in `app/utils/agentSearch.ts`) serves `GET` / `HEAD` / `QUERY` at `/.well-known/search?q={query}` **before** TanStack Start's Accept gate (preventing HTTP 406). Returns `Content-Type: text/markdown; charset=utf-8`, `Accept-Query: text/plain, application/json`, and a `# Search results for: "<query>"` heading with ranked site pages, `llms-full.txt` documentation sections, known mainnet addresses, hardcoded coins, and direct on-chain identifier routes. Advertised in HTML `<head>` (`app/routes/__root.tsx`) via `<meta name="agent:endpoint">`, `<meta name="agent:instructions">`, `<meta name="agent:method">`, and `<meta name="agent:documentation">` (`app/utils/agentSearchMeta.ts`) and in Markdown responses via `agent:` YAML front-matter. |
| **WebMCP** | `app/components/WebMCPProvider.tsx` registers read-only navigation tools (`search_explorer`, `open_transaction`, `open_account`, `open_block`, `open_releases`, `open_coin`, `open_guide`) on `navigator.modelContext` when supported. Tool definitions live in `app/components/webMcpTools.ts`; registration is cleaned up via `AbortSignal` on unmount. |
| **Out of repo** | DNS-AID (`_index._agents.explorer.aptoslabs.com` SVCB/HTTPS) and Web Bot Auth (`/.well-known/http-message-signatures-directory`) require DNS / outbound-bot signing keys and are documented in `docs/LLM_ACCESS.md`, not implemented as fake records. |

---

## 25. Feature Flags & Conditional Behavior

### FEAT-FLAGS-001 — GraphQL / Indexer Support

| Aspect | Detail |
|--------|--------|
| **Check** | `useGetIsGraphqlClientSupported` — true when indexer URL configured for network. |
| **Affects** | Coin/FA holders+transactions tabs, account coins+tokens tabs, account all-transactions mode, balance changes, table items, search enrichment. |

### FEAT-FLAGS-002 — Mainnet-Only Features

| Feature | Detail |
|---------|--------|
| Analytics page | Charts only render on mainnet. |
| Validators map | Only on mainnet. |
| APT/USD price | CoinGecko only on mainnet. |
| Peak TPS | Only on mainnet. |
| Analytics data | GCS JSON only fetched on mainnet. |
| Defunct protocol banners | Only on mainnet. |
| Transaction trace (Sentio) | Only on mainnet. |

### FEAT-FLAGS-003 — Dev Mode / Feature Name

| Aspect | Detail |
|--------|--------|
| **Check** | `useGetInDevMode` / `useFeatureName()`. |
| **Resolution** | Priority: `feature_name` cookie → `VITE_FEATURE_NAME` env var → default `"prod"`. |
| **Valid values** | `"prod"` (default), `"dev"` (Development Mode), `"earlydev"` (Early Development Mode). |
| **Feature bar** | Non-prod → red banner: "This is the {featureLabel}." |
| **Affects** | Aptos Names promo banner (only in dev/earlydev mode). |

### FEAT-FLAGS-004 — Preview Deployments

| Aspect | Detail |
|--------|--------|
| **Check** | `isPreviewDeployment` (Vercel `VITE_VERCEL_ENV` / `VERCEL_ENV`, plus leftover Netlify `VITE_NETLIFY_CONTEXT` / `CONTEXT` aliases). |
| **Affects** | Suppresses API keys on preview builds. |

---

## 26. Data Integration & Caching

### FEAT-DATA-001 — CoinGecko Price Integration

| Aspect | Detail |
|--------|--------|
| **Simple price** | `useGetPrice` — single coin ID (default "aptos") from CoinGecko simple/price API. Used in balance card for APT/USD. |
| **Market data** | `useGetCoinMarketData` — batch market data (250/request, 1500ms inter-batch). Mainnet only. Stale 30min, GC 6h, no refetch on window focus/mount, retry 1. |
| **Display** | Coins table merges CoinGecko data via `coinGeckoId`. Panora price fallback. |

### FEAT-DATA-002 — Known Address System

| Aspect | Detail |
|--------|--------|
| **Registry** | Per-network `knownAddresses` (label map) + `knownAddressBranding` (icon, description, `iconBadge`). Networks: mainnet, testnet, devnet. Unknown networks fall back to mainnet. |
| **Display** | Hash buttons: ANS + known name + scam check via `useGetNameFromAddress`. Account titles: `useKnownAddressName` / `useKnownAddressBranding`. Search: `handleLabelLookup` matches against known address labels. |
| **Branding** | Icons under `public/address-icons/`. Framework accounts share `aptosFrameworkAddressBranding.ts`. `iconBadge` overlays short text on brand icons (e.g. `0x1`). |

### FEAT-DATA-003 — Function Argument Name Overrides

| Aspect | Detail |
|--------|--------|
| **Registry** | `app/data/functionArgumentNameOverrides/` — maps `stdAddr::module::function` → argument name arrays. |
| **Lookup** | `lookupFunctionArgumentNameOverride(moduleAddress, moduleName, functionName, nonSignerArgCount)`. Uses last N entries when count matches. |
| **Consumers** | Transaction argument table (`TransactionArguments.tsx`), Run/View contract forms (`Contract.tsx`). |

### FEAT-DATA-004 — Identicons

| Aspect | Detail |
|--------|--------|
| **Technology** | `@download/blockies` — generates seed-based identicon images from addresses. |
| **Overrides** | Optional `iconSrc` from branding; falls back to blockie on load error. Optional `iconBadge` overlay. |
| **Usage** | `HashButton`, `SearchResultAvatar`, `CoinBalanceChangeTable`. |

### FEAT-DATA-005 — Emojicoin Registry

| Aspect | Detail |
|--------|--------|
| **Address** | `EMOJICOIN_REGISTRY_ADDRESS` in `app/data/index.ts`. |
| **Market derivation** | `deriveEmojicoinPublisherAddress` via `createNamedObjectAddress({ creator: REGISTRY, seed: symbolBytes })`. |
| **Usage** | Search: emoji input → derive market address → verify on-chain → coin + LP results. Verification: `VerifiedCell` classifies emoji symbol coins. |

---

## 27. PWA / Service Worker

### FEAT-PWA-001 — Progressive Web App

| Aspect | Detail |
|--------|--------|
| **Manifest** | `public/manifest.json` — standalone display, Aptos theme colors (`#0F0E0B`), icons, screenshots, categories. |
| **Service worker** | `public/sw.js` — manual registration (not Vite plugin, for SSR compatibility). Caches static assets (favicons, manifest), fetch handler with Aptos Labs domain checks, install/activate lifecycle. |
| **Deployment freshness** | JS and CSS requests use network-first with a versioned cache, so a deployed chunk update is picked up instead of being hidden behind a stale cache and reported as an "Update Available" error. |
| **Registration** | `app/client.tsx` calls `scheduleExplorerServiceWorkerRegistration` (`app/utils/registerServiceWorker.ts`) only in production, registering `/sw.js` at scope `/` on `window` `load` (immediately if the document already loaded). Development builds unregister any older Explorer worker and reload before React hydration when that worker controlled the page, so local Vite sessions cannot combine stale optimized React dependencies with the current client. Registration must live in the client bundle: production HTML is SSR, so an inline script in a static HTML shell never reaches the browser. |

### FEAT-PWA-002 — PWA share button & header layout

| Aspect | Detail |
|--------|--------|
| **PWA detection** | `app/hooks/useIsStandalonePWA.ts` — true when `matchMedia('(display-mode: standalone)')` or `'(display-mode: window-controls-overlay)'` matches, or legacy iOS `navigator.standalone === true`. SSR-safe (returns `false` server-side and on first client render). |
| **Iframe detection** | `app/hooks/useIsInIframe.ts` — true when `window.self !== window.top`, or when accessing `window.top` throws (cross-origin frame). SSR-safe (returns `false` server-side and on first client render). Cross-origin framing is only permitted for Petra Vault (FEAT-SEC-001). |
| **Trigger** | `app/components/layout/ShareButton.tsx` — `IosShareIcon` `IconButton` rendered in the persistent `Header` on every page when the explorer runs as an installed PWA **or** when the explorer is loaded inside an iframe. Hidden in regular top-level browser tabs (the browser already exposes a share/copy URL action there). No extra left margin — toolbar `columnGap` provides spacing so Share does not crowd network/language on a phone PWA. |
| **Behavior** | Calls `navigator.share({ url, title })` with the current `window.location.href` and `document.title`. Falls back to `navigator.clipboard.writeText(url)` and shows a "Link copied to clipboard" snackbar when Web Share is unavailable, the platform's `canShare` returns false, or `navigator.share` rejects with a non-`AbortError`. User-cancelled `AbortError` shows no toast. |
| **Helper** | `app/components/layout/sharePage.ts` — pure async helper returning `"shared" \| "copied" \| "cancelled" \| "error"` so the logic is unit-testable without a real browser. |
| **Why these contexts** | An installed PWA hides the address bar, and an iframe hides the embedding browser's chrome from the embedded document; surfacing a Share action in the app shell preserves shareability without cluttering the desktop browser chrome on regular tabs. |
| **Header layout** | Network and language stay in the toolbar on every viewport so PWA users can switch chain/catalog without opening the hamburger. On wide viewports (`lg+`), the theme toggle is a dedicated toolbar `IconButton` (`ColorModeToggleButton`) beside Settings; on compact viewports it remains inside `HeaderOverflowMenu` — see FEAT-THEME-001. The AppBar pads `env(safe-area-inset-*)` and the root viewport uses `viewport-fit=cover` so those controls are not under the iOS notch/home indicator. |

---

## 28. Shared UI Components

### FEAT-UI-001 — Table Virtualization

| Aspect | Detail |
|--------|--------|
| **Component** | `VirtualizedTableBody` using `@tanstack/react-virtual`. |
| **Threshold** | Virtualizes when row count > 20 (configurable per call site, e.g. 15). |
| **Render mode** | Optional `rowCount` + `renderRow(index)` so large lists do not pre-build a React child per row (used on `/coins`). |
| **Consumers** | Transactions, Blocks, Coins, Account Assets, Account Tokens, Delegation Validators tables. |

### FEAT-UI-002 — Verification Cell

| Aspect | Detail |
|--------|--------|
| **Levels** | `NATIVE_TOKEN`, `LABS_VERIFIED`, `COMMUNITY_VERIFIED`, `RECOGNIZED`, `UNRECOGNIZED`, `LABS_BANNED`, `COMMUNITY_BANNED`, `DISABLED`. |
| **Display** | Verification badges/icons on coin/FA tables. Emojicoin market detection via registry address. |

### FEAT-UI-003 — Interval Bar

| Aspect | Detail |
|--------|--------|
| **Modes** | `EPOCH` (hours/minutes/seconds countdown), `UNLOCK_COUNTDOWN` (days-heavy for staking locks). |
| **Completion** | Tooltip: "Please refresh the page…" |
| **Usage** | Validators epoch display, delegatory validator unlock countdown. |

### FEAT-UI-004 — Side Drawer

| Aspect | Detail |
|--------|--------|
| **Component** | MUI `Drawer`, anchor right, 80% width mobile, 33% desktop. |
| **Usage** | `StakingDrawer` (Delegated Staking FAQ with accordion sections — currently not wired into routes). |

### FEAT-UI-005 — Responsive Key/Value Table

| Aspect | Detail |
|--------|--------|
| **Components** | `ResponsiveKeyValueTable`, `ResponsiveKeyValueRow` in `app/components/Table/ResponsiveKeyValueTable.tsx`. |
| **Behavior** | Wide viewports: `Table` + `TableContainer` with label column ~38% width. Below `stackBelow` (default `md`): vertical stack with label (`body2` semibold), optional `description` (`caption`), then value. Rows support optional `description` under the label in both modes. Nested key/value grids: render another `ResponsiveKeyValueTable` inside a row’s value; each instance has its own context and breakpoint (optional smaller `stackBelow` on the inner table). Value cells use `minWidth: 0` so nested tables can shrink and scroll. |
| **Text selection** | Rows render through `GeneralTableRow`, which suppresses `user-select` **only** when the row navigates (`to`) or handles a click. Read-only key/value rows stay selectable, so values can be drag-selected and copied on desktop. |
| **Consumers** | Transaction Events tab: Fee Statement (`FeeStatementEventView`), Decibel formatted views (`DecibelEventView` / `EventTable`), and Multisig events (`MultisigEventView`). |

---

## 29. Analytics & Telemetry

### FEAT-TELEMETRY-001 — Google Tag Manager

| Aspect | Detail |
|--------|--------|
| **Script** | GTM injected via `initGTM` (defined in `useGoogleTagManager.ts`). |
| **Events** | `walletConnection` (address, name, network) on wallet connect. `searchStats` (network, text, result, duration) on search completion. |
| **Data layer** | Pushes to `window.dataLayer`. |

FEAT-TELEMETRY-002 (Vercel Web Analytics) and FEAT-TELEMETRY-003 (Vercel Speed Insights) were intentionally removed to cut Vercel per-event billing. Do not re-add `@vercel/analytics` or `@vercel/speed-insights` without explicit approval.

---

## 30. Releases Hub

**Routes**: `/releases`, `/releases/networks`, `/releases/aips`, `/releases/sdks`  
**Legacy redirects**: `/deployments` → `/releases/networks`, `/aips` → `/releases/aips`

### FEAT-RELEASES-001 — Networks Tab Deployment Status

| Aspect | Detail |
|--------|--------|
| **Framework release** | Shown per network from `0x1::gas_schedule::GasScheduleV2.feature_version`, mapped to a framework train via aptos-core `gas_feature_versions` (`app/utils/aptosDeploymentVersions.ts`). When unmapped, UI shows `gas N (unmapped)` and `frameworkRelease` in API data is `null`. |
| **Bytecode format (max)** | Highest Move module bytecode format enabled, derived from VM Binary Format feature flags (see `maxBytecodeFormatVersionFromFlags`). |
| **Feature flags** | Table compares on-chain `0x1::features::Features` per network (`ID`, `Name`, `AIP`, `Mainnet`, `Testnet`, `Devnet`). Static labels mirror aptos-core `FeatureFlag` (`1..=132`, `115` unassigned); labels not yet in the static list are filled from live aptos-core source when available (jsDelivr mirror). Flags tied to an Aptos Improvement Proposal render an `AIP-{N}` link opening the canonical `aptos-foundation/AIPs` markdown spec on GitHub in a new tab (`—` when none applies). |
| **Genesis time** | Each network card shows when that chain started. The genesis block (`block_timestamp` on height 0, same instant as the genesis transaction) is used when it is a real timestamp. Aptos leaves that value unset (`0`, and the genesis transaction omits `timestamp`); the card then shows block 1, whose timestamp is transaction version 1. The time links to that transaction on the card's network. Pruned fullnodes (410) are retried on the advertised archive without the gateway API key. |

---

## 31. Run Script (Advanced)

**Route**: `/run-script`

### FEAT-SCRIPT-001 — Raw Move Script Execution

| Aspect | Detail |
|--------|--------|
| **Page** | `app/pages/RunScript/Index.tsx`. Reachable from the connected-wallet menu (`WalletMenu`, "Run Script" with the advanced-action subtitle) — it signs from the wallet, so it is grouped with wallet actions instead of the public nav. The `/run-script` URL keeps working directly. |
| **Purpose** | Build, simulate, and execute a raw Move **script transaction** (`InputScriptData`) from the connected wallet. Distinct from FEAT-MODULES-001 "Run", which calls published entry functions. |
| **Input mode** | **Bytecode only.** The user pastes compiled Move script bytecode as a hex string (e.g. output of `aptos move compile-script`). Compiler-based "source mode" is intentionally not offered (no in-browser Move compiler / WASM). |
| **Type arguments** | Dynamic add/remove list of type-tag strings (e.g. `0x1::aptos_coin::AptosCoin`), passed as `typeArguments`. |
| **Function arguments** | Dynamic add/remove list. Because a script has no on-chain ABI, each argument's Move type must be declared explicitly via a dropdown (`address`, `bool`, `u8`–`u256`, `0x1::string::String`, `vector<u8>`, `vector<address>`, `vector<u64>`, or a free-form **Custom type**). Values are converted to typed BCS arguments by `convertScriptFunctionArguments` in `app/pages/RunScript/scriptArguments.ts`. `signer` / `&signer` params are **not** entered — the wallet supplies them. |
| **Bytecode validation** | `normalizeScriptBytecode` adds a `0x` prefix if missing and rejects empty, non-hex, or odd-length input. |
| **Simulate** | Requires a connected wallet. Builds via `sdkV2Client.transaction.build.simple({sender, data})` then `transaction.simulate.simple({signerPublicKey, transaction})` (`AptosSdkClient` loads the ts-sdk transaction functions on first use); renders status, gas used, event/change counts, and the full JSON response. |
| **Execute** | Signs and submits the script `InputTransactionData` via `useSubmitTransaction` (FEAT-WALLET-002); on success shows the tx hash with a link to `/txn/{hash}/overview`. |
| **Warnings** | Two prominent alerts: an **error** alert stating this is an advanced, potentially irreversible action (a malicious script can move assets), and a **warning** alert urging the user to simulate first and read the simulation output (status, gas, events, changes) carefully. |
| **Wallet gating** | When disconnected, shows `WalletConnector` instead of the action buttons. Network match is enforced by `useSubmitTransaction`. |
| **Metadata** | `PageMetadata` with `noIndex` (advanced tool, not indexed). |

---

## 32. Security Headers

### FEAT-SEC-001 — Iframe ancestors (Petra Vault)

| Aspect | Detail |
|--------|--------|
| **Policy** | `Content-Security-Policy: frame-ancestors 'self' https://vault.petra.app` |
| **Allowed ancestors** | Same-origin frames, and Petra Vault (`https://vault.petra.app`) so multisig users can run explorer (module Run / proposals) inside Vault. |
| **Denied** | Any other embedding origin. The policy is not `frame-ancestors *` and is not `'none'`. |
| **Not used** | `X-Frame-Options: DENY` / `SAMEORIGIN`. `X-Frame-Options` cannot allowlist a third-party origin (`ALLOW-FROM` is obsolete). Sending `DENY` together with CSP can still block Vault in Safari. |
| **Surfaces** | `vercel.json` `headers` on `/` and `/(.*)` (static assets and host-applied HTML). SSR `app/ssr.tsx` calls `attachFrameAncestorsHeader` (`app/utils/frameAncestors.ts`) on markdown and HTML function responses because Vercel host headers do not always apply to TanStack Start functions. |
| **Related** | FEAT-PWA-002 (in-app Share when framed), FEAT-ACCOUNT-003 (Petra Vault banner). |

---

## 33. Internationalization

### FEAT-I18N-001 — Message catalogs and locale resolution

| Aspect | Detail |
|--------|--------|
| **Library** | In-repo helpers in `app/i18n/` (no extra npm i18n dependency). Nested JSON-like catalogs, `{name}` interpolation, `t` / `tList`, and a small inline markup parser (`**bold**`, `` `code` ``, `[label](href)`). |
| **English source** | `app/i18n/messages/en.ts` (and `app/i18n/messages/en/*.ts`) is the complete source catalog for chrome, settings, search, the user guide, and remaining explorer UI copy. |
| **Shipped locales** | Every registered catalog in `SUPPORTED_LOCALES` (see FEAT-SETTINGS-003) is available in the language picker. The picker lists English first, then other catalogs alphabetically by native name (`LANGUAGE_PICKER_LOCALES`); registration order in `SUPPORTED_LOCALES` does not control display order. Picker rows show the native name plus `localeShortLabel`. Every non-English locale matches the full English key tree (`FULL_UI_LOCALES`). Missing keys fall back to English at runtime. Automated tests enforce key/placeholder parity for full-UI locales and subset/placeholder parity for any chrome-only locale. |
| **Adding a locale** | Add a catalog file, register it in `SUPPORTED_LOCALES` / `messageCatalogs` / `LOCALE_META` and add its loader to `app/i18n/messages/loaders.ts`, and update the shipped-locales table in `AGENTS.md` in the same PR (`app/i18n/agentsLocales.test.ts` fails if the list diverges). Also update FEAT-SETTINGS-003. Generate TypeScript from JSON with `node scripts/i18n-json-to-catalog.mjs`. Missing keys fall back to English. New catalogs do not need to be inserted in picker display order — `LANGUAGE_PICKER_LOCALES` sorts by native name. |
| **Provider** | `I18nProvider` (inside `ExplorerSettingsProvider`) resolves locale and updates `document.documentElement.lang` / `dir` (and `og:locale` when present) after hydration. Only the English catalog is in the initial bundle; a non-English catalog is a separate chunk loaded via `loadMessageCatalog` when that locale becomes active. The UI stays on the previous catalog (text and number/date formatting together) until the new one arrives, and falls back to English if the chunk fails to load. `useTranslation()` falls back to English when no provider is mounted. |
| **Formatting helpers** | Locale-bound `formatNumber`, `formatInteger`, `formatBigInt`, `formatIntegerString`, `canonicalIntegerString`, `formatCompactNumber`, `formatDateTime`, `formatTimestamp`, `formatMonthDay`, and `formatRelativeTime` wrap `Intl`. Locale metadata selects intended regional tags (for example `pt-BR`) so decimal separators, grouping (including Indian grouping), date order, compact suffixes, relative times, and 12/24-hour conventions follow the selected locale. Date/time output defaults to UTC so SSR and hydration match. After hydration, FEAT-SETTINGS-004 can switch displayed chain timestamps to the browser time zone; chart day labels stay on the UTC calendar date. User-visible integers (including ledger versions, block heights, sequence numbers, and counts), decimals, timestamps, chart axes, and currency grouping go through these helpers rather than `toLocaleString("en-US")` or date-fns English relative time. Ledger versions and block heights that use grouped display include a copy control (`IntegerValue` `copyable`) that writes `canonicalIntegerString` (ASCII digits, no grouping) so the clipboard value can be pasted into search, URLs, and APIs. |
| **Remaining UI copy** | Account balance and CSV export, user-transaction filters, multisig pending/owners, call traces, fee-statement events, FA dispatchable properties, coin/FA supply tooltips, validator epoch/node counts, analytics totals, gas-unit amounts, and the home-page hero/CTAs/empty-search copy read from catalogs rather than hardcoded English. |

---

## 34. User Guide

**Route**: `/guide` (legacy `/help` redirects here, preserving `?network=`)

### FEAT-GUIDE-001 — In-app user guide

| Aspect | Detail |
|--------|--------|
| **Content** | Article-style guide covering what the explorer is, chrome, search, networks, transactions, accounts/objects, modules, blocks, validators, assets, analytics, releases, Run Script, configuration, wallet, verification, URLs/agents, glossary, and troubleshooting. Copy lives in i18n catalogs (English source plus shipped translations). |
| **TOC** | Sticky "On this page" nav with hash links to each section; on `lg+` viewports it sits immediately left of the centered article. On compact viewports the TOC stays above the article. The entry for the section currently in view is highlighted while scrolling. |
| **Layout** | The guide column is width-constrained (`min-width: 0`, wrapping long tokens) so it does not extend the page sideways. On `lg+`, a three-column grid (`1fr` / ~42rem article / `1fr`) centers the article; the TOC is sticky in the left rail beside it (small column gap). Title and intro are centered above. Below `lg`, the TOC stacks above the article. Body copy uses a relaxed line height. |
| **Navigation** | Header help icon (desktop), overflow menu (compact), footer link. WebMCP `open_guide` tool. |
| **Metadata** | `PageMetadata` type `article`, canonical `/guide`. |

---

## Appendix A: URL Pattern Reference

| URL Pattern | Feature ID |
|-------------|------------|
| `/` | FEAT-SEARCH-001, FEAT-SEARCH-004 |
| `/?search=...` | FEAT-SEARCH-001 |
| `/transactions` | FEAT-TXLIST-001 |
| `/blocks` | FEAT-BLOCKS-001 |
| `/coins` | FEAT-COINS-001 |
| `/analytics` | FEAT-ANALYTICS-001 |
| `/verification` | FEAT-VERIFY-001 |
| `/guide` | FEAT-GUIDE-001 |
| `/help` | FEAT-GUIDE-001 (redirect to `/guide`) |
| `/settings` | FEAT-SETTINGS-001, FEAT-SETTINGS-004 |
| `/validators/$tab` | FEAT-VALIDATORS-001 |
| `/account/$address/$tab` | FEAT-ACCOUNT-005 |
| `/object/$address/$tab` | FEAT-ACCOUNT-005 |
| `/account/$address/modules/$splat` | FEAT-MODULES-001 |
| `/object/$address/modules/$splat` | FEAT-MODULES-001 |
| `/txn/$txnHashOrVersion/$tab` | FEAT-TXN-001 |
| `/block/$height/$tab` | FEAT-BLOCK-001 |
| `/coin/$struct/$tab` | FEAT-COIN-001 |
| `/fungible_asset/$address/$tab` | FEAT-FA-001 |
| `/token/$tokenId/$tab` | FEAT-TOKEN-001 |
| `/validator/$address` | FEAT-VALDEL-001 |
| `/releases/$tab` | FEAT-RELEASES-001 |
| `/run-script` | FEAT-SCRIPT-001 |

## Appendix B: Existing Test Coverage

| Test File | Covers |
|-----------|--------|
| `app/utils/utils.test.ts` | Address utilities, formatting, validation, timestamps |
| `app/utils/cliCommand.test.ts` | CLI command generation from payloads; FEAT-TXN-002/005 (extract decrypted encrypted entry functions) |
| `app/utils/transactionPayload.test.ts` | FEAT-TXN-002 / FEAT-TXN-005 (encrypted payload helpers: displayable entry extraction, claimed entry formatting, state labels) |
| `app/utils/transactionPayload.localnet.test.ts` | FEAT-TXN-002 / FEAT-TXN-005 (live localnet: submit encrypted transfer, assert pending ciphertext + decrypted entry parsing; gated by `APTOS_LOCALNET=1`) |
| `app/components/IndividualPageContent/JsonViewCard.test.tsx` | FEAT-TXN-005 (long-string expansion is separate from copying; hover copy button copies the complete raw value) |
| `app/utils/moveDecompiler.test.ts` | FEAT-MODULES-004 (decompiler helpers) |
| `app/utils/moveCodeNavigation.test.ts` | FEAT-MODULES-005 (cross-module link path building and resolution) |
| `app/pages/RunScript/scriptArguments.test.ts` | FEAT-SCRIPT-001 (script argument BCS encoding, bytecode normalization) |
| `app/utils/resolveCjsDefaultExport.test.ts` | FEAT-MODULES-001 (CJS default export interop for syntax highlighter) |
| `app/utils/syntaxHighlighterCreateElement.test.ts` | FEAT-MODULES-001 (module code view syntax highlighting) |
| `app/utils/moduleErrorHandler.test.ts` | FEAT-ERROR-001 (chunk error handling, reload behavior) |
| `app/utils/llmsRouteCoverage.test.ts` | FEAT-SEO-003 (LLM doc drift) |
| `app/utils/serovalCve.test.ts` | CVE-2026-104846 / GHSA-p6vx-979v-rg4c (lockfile and installed `seroval` stay on `>=1.6.2`; dist includes the thenable guard) |
| `app/utils/agentSkillsIndex.test.ts` | FEAT-SEO-004 (agent-skills index schema, digest integrity, frontmatter) |
| `app/utils/vercelHeaders.test.ts` | FEAT-SEO-004 (homepage and global RFC 8288 discovery `Link` headers; `framework: tanstack-start`, `buildCommand`, and no pinned `outputDirectory` so production is Nitro SSR), FEAT-SEC-001 (`Content-Security-Policy: frame-ancestors` allowlist; no `X-Frame-Options`) |
| `app/utils/frameAncestors.test.ts` | FEAT-SEC-001 (CSP allowlist is `'self'` + Petra Vault; SSR helper sets CSP when missing and does not send `X-Frame-Options`) |
| `app/utils/nitroSsrRenderer.test.ts` | FEAT-SEO-004 (`nitro({renderer: false})` and no root `index.html`, so Start SSR owns the `/**` route instead of Nitro's `renderer-template`) |
| `app/utils/registerServiceWorker.test.ts` | FEAT-PWA-001 (service worker registration from the hydrated client bundle) |
| `app/utils/mcpServerCard.test.ts` | FEAT-SEO-004 (MCP Server Card minimum fields and advertised WebMCP tools) |
| `app/utils/acceptMarkdown.test.ts` | FEAT-SEO-004 (`Accept: text/markdown` negotiation helper) |
| `app/utils/markdownHomeNegotiation.test.ts` | FEAT-SEO-004 (SSR markdown response headers, `agent:` YAML front-matter, homepage vs path stub, well-known skip) |
| `app/utils/agentSearch.test.ts` | FEAT-SEO-004 (Search for Agents `/.well-known/search` GET/HEAD/QUERY, `Accept-Query` header, `# Search results for:` heading, identifier routing, known addresses/coins/docs search, HTML `agent:*` meta & YAML front-matter) |
| `app/utils/agentDiscoveryHeaders.test.ts` | FEAT-SEO-004 (SSR `Link` / `Vary: Accept` attachment, relative request URLs) |
| `app/utils/agentCard.test.ts` | FEAT-SEO-004 (A2A Agent Card fields and WebMCP-aligned skills) |
| `app/utils/authDiscovery.test.ts` | FEAT-SEO-004 (`/auth.md` H1 + public RFC 9728 PRM) |
| `app/components/webMcpTools.test.ts` | FEAT-SEO-004 (WebMCP navigation tools: routing, validation), FEAT-GUIDE-001 (`open_guide`) |
| `app/i18n/translate.test.ts` | FEAT-I18N-001 (interpolation, nested keys, catalog fallback) |
| `app/i18n/I18nProvider.test.tsx` | FEAT-I18N-001 (lazy catalog loading: stale loads ignored, English fallback when a chunk fails) |
| `app/i18n/detectLocale.test.ts` | FEAT-I18N-001 (locale preference and browser-language resolution) |
| `app/i18n/format.test.ts` | FEAT-I18N-001 (`Intl` number/date helpers; `canonicalIntegerString` for clipboard identifiers), FEAT-SETTINGS-004 (explicit local time zone shifts `formatTimestamp`) |
| `app/i18n/timestampTimeZone.test.ts` | FEAT-SETTINGS-004 (UTC until hydration; browser zone only when the preference is on) |
| `app/i18n/timestampTimeZone.hook.test.tsx` | FEAT-SETTINGS-004 (saved local-time preference reaches `useTranslation` formatters after hydration) |
| `app/components/IndividualPageContent/ContentValue/IntegerValue.test.tsx` | FEAT-I18N-001 / FEAT-TXN-002 / FEAT-BLOCK-001 (locale-grouped display; copy writes ungrouped ASCII integer; link href stays ungrouped) |
| `app/i18n/parseInlineMarkup.test.ts` | FEAT-I18N-001 (bold/code/link markup and internal vs external hrefs) |
| `app/i18n/messages.en.test.ts` | FEAT-I18N-001 / FEAT-GUIDE-001 / FEAT-SEARCH-004 (English chrome, guide, tabs, fields, errors, verification titles, landing-page copy; shipped locale key/placeholder parity) |
| `app/i18n/messages.catalogs.test.ts` | FEAT-I18N-001 (locale metadata; full-UI locales match English keys; any chrome-only locale is an English-key subset) |
| `app/i18n/agentsLocales.test.ts` | FEAT-I18N-001 (`AGENTS.md` shipped-locales table matches `SUPPORTED_LOCALES` / `LOCALE_META`) |
| `app/components/layout/LanguageSelect.test.tsx` | FEAT-SETTINGS-003 / FEAT-CHROME-001 (header language control shows the current locale code, lists catalogs in `LANGUAGE_PICKER_LOCALES` order with native name plus short code, persists `aptos-explorer-locale`, and restores the catalog after remount; Settings select lists the same rows and keeps the closed value as the native name) |
| `app/i18n/locales.test.ts` | FEAT-SETTINGS-003 / FEAT-CHROME-001 (`localeShortLabel` compact codes for every shipped locale; `localePickerRowLabel` joins native name and code; `LANGUAGE_PICKER_LOCALES` is English-first then native-name alphabetical) |
| `app/components/layout/HeaderOverflowMenu.test.tsx` | FEAT-CHROME-001 (compact hamburger opens without locking body scroll; 48px IconButton with 24×24 glyph; Language item shows the current native name) |
| `app/components/layout/headerOverflow.test.ts` | FEAT-CHROME-001 (desktop toolbar overflow → compact chrome with hysteresis) |
| `app/settings/ExplorerSettings.test.tsx` | FEAT-SETTINGS-003 (cross-tab `storage` events reload `aptos-explorer-locale`) |
| `app/components/layout/NetworkSelect.test.tsx` | FEAT-NETWORK-001 (header network dropdown opens without locking body scroll; choosing an option updates the URL; status-dot mapping; Select Network tooltip does not cover Mainnet while the menu is open) |
| `app/pages/Guide/guideSections.test.ts` | FEAT-GUIDE-001 (section ids, titles, body copy) |
| `app/pages/Guide/GuidePage.test.tsx` | FEAT-GUIDE-001 (guide page layout, TOC, article sections) |
| `app/pages/Guide/useGuideActiveSection.test.ts` | FEAT-GUIDE-001 (TOC active-section selection from intersection ratios and scroll spy hook) |
| `app/utils/routerParams.test.ts` | FEAT-ROUTING-003 (`pathSplatToSegments` normalization) |
| `app/api/hooks/aptosFeatureFlags.test.ts` | FEAT-RELEASES-001 (feature bitmap decoding, static flag labels including 131–132, AIP number & canonical GitHub URL mapping) |
| `app/pages/Deployments/FeatureFlagsTable.test.tsx` | FEAT-RELEASES-001 (Feature Flags table AIP column links, unlinked `—` fallback, and new flag rows) |
| `app/api/hooks/aptosFeatureFlagsUpstream.test.ts` | FEAT-RELEASES-001 (upstream Rust enum parse for unlisted feature flag names) |
| `app/api/hooks/useGetNetworkStatus.test.ts` | FEAT-RELEASES-001 (`fetchNetworkStatus`, genesis time from transaction 1) |
| `app/api/hooks/genesisTimestamp.test.ts` | FEAT-RELEASES-001 (genesis timestamp selection; archive retry without the gateway key) |
| `app/utils/mapWithConcurrencyLimit.test.ts` | FEAT-BLOCKS-001 (bounded concurrency for batched REST fetches) |
| `app/pages/Blocks/blockRange.test.ts` | FEAT-BLOCKS-001 (inclusive `start`/`end` height ranges, legacy `?start=` cursor, live tip, previous/next steps, fetch cap) |
| `app/utils/sentioCallTrace.test.ts` | FEAT-TXN-010 (Sentio helpers: network ID, paths, address normalization, node validation) |
| `app/api/client.test.ts` | FEAT-RATELIMIT-003 (API error classification, 429 → `emitRateLimit`), 404-shaped `isNotFoundError` / `toResponseError` |
| `app/api/hooks/useGetObjectRefs.test.ts` | FEAT-ACCOUNT-010 (object ref detection in transactions) |
| `app/api/hooks/useGetAccountKeyType.test.ts` | FEAT-ACCOUNT-010 (key type & public key resolution across fullnode REST, uncredentialed archival REST fallback for pruned accounts like `greg.apt`, Indexer GraphQL `(sender, sequence_number)` fallback, AIP-115/AIP-123 orderless/stateless accounts, post-rotation orderless txns, DAA skip, and 429 fail-fast) |
| `app/pages/Account/utils/accountKeyType.test.ts` | FEAT-ACCOUNT-010 (key type extraction across Ed25519, Multi-Ed25519, Single Key incl. Passkey/WebAuthn & PQ, MultiKey, DAA/Account Abstraction `abstract_signature`, `no_account_signature`, flattened/wrapped `single_sender`, flat indexer signatures, multi-agent / fee-payer / secondary-signer unwrap) |
| `app/pages/Account/utils/accountPublicKey.test.ts` | FEAT-ACCOUNT-010 (public key extraction & SHA3-256 authentication-key verification across legacy Ed25519 incl. `greg.apt`, Multi-Ed25519, SingleKey incl. Ed25519/Secp256k1/Secp256r1/Keyless/Federated Keyless/SLH-DSA-SHA2-128s/ML-DSA-44 and flat indexer shapes, MultiKey, rotated-key mismatch rejection, and multi-agent/fee-payer unwrap) |
| `app/pages/Account/Tabs/InfoTab.test.tsx` | FEAT-ACCOUNT-010 (Info Tab Key Type & Public Key rows: verified single/multi-key display, DAA/Account Abstraction/Passkey/No Account Signature chips, stateless/orderless `sequence_number: 0` detection, unknown state for 0 transactions and rotated-key auth-key mismatch, loading & error states) |
| `app/api/hooks/useGetAccountResource.test.ts` | FEAT-MODULES-008 (`mapRegistryQueryToAccountPackages`: 404 → empty packages, not error) |
| `app/api/moveResource.test.ts` | FEAT-VALIDATORS-002 / FEAT-VALDEL-001 (`toMoveResource` wraps SDK inner payloads into REST `{type, data}` and does not double-wrap; `moveResourceData` reads either shape) |
| `app/api/hooks/useGetValidatorSet.test.ts` | FEAT-VALIDATORS-002 (`readValidatorSet`: REST-wrapped and SDK-unwrapped ValidatorSet payloads produce active validators; missing resource → empty) |
| `app/pages/Validators/ValidatorsLoading.test.tsx` | FEAT-VALIDATORS-002 (All Nodes loading spinner + "Loading validators..." copy) |
| `app/api/hooks/useGetValidators.test.ts` | FEAT-VALIDATORS-002 (`buildValidatorsFromSources`: empty stats JSON → chain-only rows + optional operator map; merge when JSON present; patch missing/zero operator_address rows from `0x1::stake::StakePool`; `isOperatorAddressMissing` heuristic; `fetchValidatorsRawData` non-ok HTTP status error handling) |
| `app/pages/Validators/Delegation/hooks/validatorDataService.test.ts` | FEAT-VALIDATORS-003 (`getBatchUserStakes`: indexer-first lookup of pools the wallet delegates to; bounded concurrency cap of 6; propagates 429/5xx/indexer failures instead of caching false zeros; 404 per-pool fallback to zero; empty-input guard) |
| `app/pages/Validators/Delegation/EnhancedDelegationValidatorsTable.loading.test.tsx` | FEAT-VALIDATORS-003 (desktop loading skeleton: one cell per disconnected column, with the address / status / other widths, plus the "Loading validators..." spinner) |
| `app/pages/Validators/Delegation/RewardsEarnedApt.test.ts` | FEAT-VALIDATORS-003 (`formatRewardsEarnedApt`: decimal APT rewards formatting, zero/rounding, locale separators; avoids `BigInt` on fractional rewards) |
| `app/pages/DelegatoryValidator/resolveValidatorData.test.ts` | FEAT-VALDEL-001 (`resolveValidatorData`: StakePool-only fallback when validator lists are empty; prefer list stats; never-active indexer pool row; unpadded vs padded address match; missing list operator filled from StakePool) |
| `app/pages/DelegatoryValidator/index.test.tsx` | FEAT-VALDEL-001 (`/validator/$address` renders title + staking bar + detail card when `useGetValidators` and the indexer pool list are empty but `0x1::stake::StakePool` exists, including when the resource is the SDK-unwrapped inner payload; invalid address, StakePool query error, loading skeletons, missing StakePool not-found, commission-change banner, connected-wallet My Deposits) |
| `app/api/hooks/delegations/useGetDelegationNodeCommissionChange.test.ts` | FEAT-VALDEL-002 (commission-change view query is disabled when the validator address is empty and enabled when present) |
| `app/pages/DelegatoryValidator/MyDepositsSection.test.tsx` | FEAT-VALDEL-004 (My Deposits action buttons exist in both layouts: mobile card list — no table — and desktop table, with `UNSTAKE` / `RESTAKE` labels derived from the stake status) |
| `app/pages/DelegatoryValidator/utils.test.ts` | FEAT-VALDEL-001 (`getLockedUtilSecs` reads `locked_until_secs` from REST-wrapped and SDK-unwrapped StakePool payloads and returns null instead of throwing when the field is missing), FEAT-VALDEL-004 (My Deposits reward replay across legacy/current delegation event names, pending-inactive withdrawal replay, same-version `event_index` ordering, zero-reward display helper, `getStakeOperationLabel` action labels shared by the desktop table and the mobile deposit cards) |
| `app/api/hooks/useGetFaIsDispatchable.test.ts` | FEAT-FA-002 (FA dispatch detection: `0x1::fungible_asset::DispatchFunctionStore` presence + parsing of withdraw/deposit/derived_balance `FunctionInfo`, plus `derived_supply` from `0x1::fungible_asset::DeriveSupply`, with malformed-entry rejection; React hook wrapper loading/loaded states via mocked `useGetAccountResources`) |
| `app/pages/FungibleAsset/Tabs/DispatchablePropertiesValue.test.tsx` | FEAT-FA-002 (Dispatchable chip rendering + per-hook source links pointing at `/account/{module_address}/modules/code/{module_name}`) |
| `app/api/hooks/confidentialAssetViews.test.ts` | FEAT-FA-002 / FEAT-COIN-002 / FEAT-ACCOUNT-007 (confidential-asset view response parsing) |
| `app/context/rate-limit/RateLimitContext.test.tsx` | FEAT-RATELIMIT-001 (rate limit context state management) |
| `app/context/rate-limit/rateLimitEvents.test.ts` | FEAT-RATELIMIT-001 (rate limit event detection) |
| `app/context/rate-limit/settingsEvents.test.ts` | FEAT-SETTINGS-001 / FEAT-RATELIMIT-001 (settings ↔ rate-limit event bridge) |
| `app/lib/aptosGatewayAuth.test.ts` | FEAT-RATELIMIT-004 (`Authorization: Bearer` mapping; SDK `API_KEY`; no ignored `api-key` header) |
| `app/lib/readProcessEnv.test.ts` | FEAT-RATELIMIT-004 (SSR env read stays dynamic; `process["env"]` source contract) |
| `app/lib/vercelProductionApiKeys.test.ts` | FEAT-RATELIMIT-004 (Vercel production build refuses missing `VITE_APTOS_*` client keys) |
| `app/global-config/useFeatureName.test.ts` | FEAT-FLAGS-003 (cookie → env → default resolution) |
| `app/data/knownAddressBranding.test.ts` | FEAT-DATA-002 (known address branding lookups per network) |
| `app/data/knownAddresses.test.ts` | FEAT-DATA-002 (known address system: labels, branding, fallback), FEAT-DATA-005 (emojicoin registry address) |
| `app/data/defunctProtocols.test.ts` | FEAT-ACCOUNT-003 (defunct protocol registry shape, uniqueness, known-address `// defunct` / `// winding_down` comment drift) |
| `app/data/functionArgumentNameOverrides/lookup.test.ts` | FEAT-DATA-003 / FEAT-MODULES-006 (argument name override lookup) |
| `app/types/defunctProtocol.test.ts` | FEAT-ACCOUNT-003 (withdrawal plugin validation) |
| `app/settings/clientSettings.test.ts` | FEAT-SETTINGS-001 (settings persistence, sanitization), FEAT-I18N-001 (locale preference), FEAT-SETTINGS-003 (locale storage key is part of settings sync), FEAT-SETTINGS-004 (local timestamp preference persists without API keys) |
| `app/pages/Settings/SettingsPage.test.tsx` | FEAT-SETTINGS-004 (Timestamps switch, local-zone preview, save writes `aptos-explorer-local-timestamps`) |
| `app/themes/colors/aptosBrandColors.a11y.test.ts` | FEAT-THEME-001 (WCAG contrast regression) |
| `app/context/color-mode/ProvideColorMode.test.tsx` | FEAT-THEME-001 (SSR light-mode Outlet hydration gate) |
| `app/components/hooks/usePageMetadata.structuredData.test.ts` | FEAT-SEO-001 (JSON-LD generation and safe HTML serialization), FEAT-SEARCH-001 (search text survives JSON-LD serialization) |
| `app/components/IndividualPageContent/ContentValue/CurrencyValue.test.tsx` | Currency formatting (octa → APT) |
| `app/components/Table/verifiedLevel.test.ts` | FEAT-COIN-003 / FEAT-UI-002 (verification level determination: native, verified, banned, recognized, unverified, disabled) |
| `app/pages/Transaction/utils.test.ts` | FEAT-TXN-002/003 (tx amounts, counterparty including decrypted encrypted payloads, balance changes), FEAT-TXN-013 (multisig transaction detection) |
| `app/pages/Transaction/helpers.test.tsx` | FEAT-TXN-002 (overview info tooltips for status, receiver, smart contract, amount, and signature) |
| `app/pages/layout/Search/searchNumeric.test.ts` | FEAT-SEARCH-002 (ledger-bounded numeric search; pruned versions still produce a transaction result; containing-block REST vs archive then indexer last resort; grouped locale integers parse as ungrouped versions) |
| `app/api/archivalNode.test.ts` | FEAT-SEARCH-002 / FEAT-TXN-014 (parse `archival_endpoint` / `x-aptos-archival-endpoint`; `api.*` → `archive.*` host derivation; hash existence retries archival without credentials; version/block archival fetch) |
| `app/api/v2.block.test.ts` | FEAT-BLOCK-001 (pruned `getBlockByHeight` / `getBlockByVersion` load from archive after fullnode miss) |
| `app/api/prunedTransaction.test.ts` | FEAT-TXN-014 (detect 404/410 / `version_pruned` REST errors) |
| `app/api/indexerTransaction.test.ts` | FEAT-TXN-014 (indexer timestamp conversion; map user / block-metadata rows; hash lookups skipped; gas_used from FA gas fee; `getBlockHeightForVersion`) |
| `app/api/client.transaction.test.ts` | FEAT-TXN-014 (`getTransaction` REST success skips archive/indexer; prune uses archive first and skips indexer on hit; archive miss/error then indexer reconstruction; pruned hash loads from archive; SDK archive 401 still retries unauthenticated; non-prune errors do not) |
| `app/api/legacyClient.test.ts` | FEAT-TXN-014 (legacy REST client retries 410 against `archival_endpoint`) |
| `app/components/Table/GeneralTableRow.test.tsx` | FEAT-UI-005 / FEAT-TXN-004 (read-only rows stay text-selectable; rows with `to` or `onClick` keep `user-select: none`) |
| `app/pages/Transaction/Tabs/Components/MultisigEventView.test.tsx` | FEAT-TXN-004 (multisig event detection, formatted summary/rows, v1/v2 name normalization, raw-JSON fallback, extra-field surfacing, payload decoding in execution and CreateTransaction events) |
| `app/pages/Transaction/Tabs/Components/decodeMultisigPayload.test.ts` | FEAT-TXN-004 (BCS decoding of multisig payload bytes into an entry function; empty/invalid fallbacks) |
| `app/pages/Transaction/Tabs/Components/decodeMoveArgument.test.ts` | FEAT-TXN-011 / FEAT-TXN-004 (ABI-typed BCS argument decoding: address, ints, bool, String, vector, Object, Option; positional alignment and invalid/leftover fallbacks) |
| `app/pages/Transaction/Tabs/Components/useEntryFunctionArgNames.test.ts` | FEAT-TXN-011 (entry function arg / type-param name resolution from Move source, signer-slot dropping, no-source fallback) |
| `e2e/smoke.spec.ts` | FEAT-GUIDE-001 / FEAT-CHROME-001 / FEAT-NETWORK-001 / FEAT-SETTINGS-003 (Playwright: `/guide` loads; document does not overflow horizontally on desktop and a 375px viewport; header language control is present on desktop and a 375px viewport next to the network selector; hamburger and network dropdown open on a 375px viewport without body scroll-lock; hamburger stays a 48px tap target) |
| `e2e/transaction-balance-change.spec.ts` | FEAT-TXN-003 (Playwright: testnet Balance Change tab loads indexer FA activities; asserts gas-fee row; skips outside CI when testnet gateway returns 401 for local preview origin) |
| `e2e/transaction-payments.spec.ts` | FEAT-TXN-016 (Playwright: Payments tab hidden on fees-only testnet txn; shown and explains a live P2P transfer) |
| `e2e/encrypted-transaction-localnet.spec.ts` | FEAT-TXN-002 / FEAT-TXN-005 (Playwright: submit encrypted transfer on localnet, assert overview Encryption chips + Coin Transfer + Payload tab; gated by `APTOS_LOCALNET=1`) |
| `app/pages/Transaction/Tabs/Components/SignatureOverviewTable.test.tsx` | FEAT-TXN-002 / FEAT-TXN-017 (signature overview: Ed25519, multi-Ed25519, single_sender, multi_agent, fee_payer, PQ banner & SLH-DSA-SHA2-128s / ML-DSA-44 rows, fallbacks; stable keys for duplicate secondary addresses) |
| `app/utils/postQuantumSignature.test.ts` | FEAT-TXN-017 (PQ signature detection across REST `slh_dsa__sha2_128s`, SDK/indexer `slh_dsa_sha2_128s`, REST `ml_dsa44`, SDK/indexer `ml_dsa_44`, SingleKey, MultiKey, multi-agent, fee-payer, pending/system txns, and future NIST PQC families) |
| `app/components/PostQuantumBadge.test.tsx` | FEAT-TXN-017 (compact `PQ` lock pill, title `Post-Quantum` chip with scheme, transaction badge gating, and `PostQuantumSignatureBanner` with AIP-137 link and partial-signer note) |
| `app/pages/Transaction/Tabs/Components/TransactionFunction.test.tsx` | FEAT-TXLIST-003 / FEAT-TXN-002 (Coin Transfer vs Fungible Asset Transfer labels for coin, `transfer_fungible_assets`, and `primary_fungible_store::transfer`) |
| `app/pages/Transaction/Tabs/Components/moveParamTypeDisplay.test.ts` | FEAT-TXN-011 (Move type display badges) |
| `app/pages/Transaction/txnTabValues.test.ts` | FEAT-TXN-001 (tab selection by transaction type, shared `overview` tab component dispatch, trace tab only for user txns), FEAT-TXN-016 (Payments tab only when a payment is identified), FEAT-TXN-008 (legacy overview path rewrite), FEAT-TXN-012 (conditional Modules tab) |
| `app/utils/decibel/parser.test.ts` | FEAT-TXN-001 / FEAT-TXN-002 (Decibel txn detection; order/deposit/withdraw/bulk/twap parsing; `place_bulk_orders_to_subaccount` and `place_bulk_orders_to_subaccount_with_repricing` ladders + `max_collapse_size`; BulkOrderPlaced/Filled events) |
| `app/pages/Transaction/Tabs/DecibelTab.test.tsx` | FEAT-TXN-001 / FEAT-TXN-002 (Decibel tab: with_repricing bulk detail, max collapse size / unlimited, event-only bulk ladders) |
| `app/pages/Transaction/Tabs/parseDecibelPerpFromPayload.test.ts` | FEAT-TXN-002 (Overview Actions recognizes bulk and with_repricing bulk entry functions) |
| `app/pages/Transaction/payments/identifyPayments.test.ts` | FEAT-TXN-016 (P2P, controlled/partner hops, confidential amount hiding, public↔confidential, exchange I/O, fee breakdown, Mermaid multi-step, client-trace fallback) |
| `app/pages/Transaction/payments/clientTrace.test.ts` | FEAT-TXN-016 (client-side call-graph tracker remains disabled) |
| `app/pages/Transaction/Tabs/PaymentsTab.test.tsx` | FEAT-TXN-016 (Payments tab copy, visible fee breakdown, encrypted confidential amounts, Mermaid source for multi-leg flows) |
| `app/pages/Transaction/transactionModuleChanges.test.ts` | FEAT-TXN-012 (parse PublishPackage events and module write-set rows) |
| `app/pages/Transaction/txnTabInvariants.test.ts` | FEAT-TXN-009 (DEX/LSD protocol coverage), TransactionTypeName enum values |
| `app/pages/Transaction/cctp/formatRecipient.test.ts` | FEAT-TXN-009 (CCTP mint recipient formatting: EVM, Noble, Solana, Sui, Aptos) |
| `app/pages/Transaction/cctp/domains.test.ts` | FEAT-TXN-009 (CCTP domain names and EVM domain recipient formatting) |
| `app/pages/Transaction/cctp/parseCctpEvents.test.ts` | FEAT-TXN-009 (CCTP DepositForBurn / MintAndWithdraw event parsing) |
| `app/pages/Transaction/cctp/cctpScan.test.ts` | FEAT-TXN-009 (WormholeScan transfer link helper) |
| `app/pages/Transaction/confidentialAsset/parseConfidentialAssetEvents.test.ts` | FEAT-TXN-009 (confidential asset event and payload parsing) |
| `app/pages/Account/hooks/useAccountTabValues.test.ts` | FEAT-ACCOUNT-005 (tab set computation: all GraphQL/object/multisig combos, analytics enabled by default + kill-switch flag, invariants) |
| `app/api/hooks/useGetAccountTransactionHeatmap.test.ts` | FEAT-ACCOUNT-015 (split core `account_transactions`+`user_transaction` query, progressive `useInfiniteQuery` keyset pagination & deduplication, real `AbortController` fetch cancellation & 429 rate-limit emission, lazy gas & counterparty enrichment chunks, error-recovery `refetchOnMount`, non-retryable `retry: false`, system-only account handling) |
| `app/pages/Account/Tabs.test.tsx` | FEAT-ACCOUNT-015 (Account Analytics tab enabled by default with React.lazy + Suspense code-splitting, cached revisit, SSR skeleton, plus disabled feature-flag fallback) |
| `app/utils/accountTabRoutes.test.ts` | FEAT-ACCOUNT-012 / FEAT-ACCOUNT-015 (`/account/$address/analytics`, `/object/$address/analytics`, and `?tab=analytics` routes active when enabled + feature-flag redirect coverage) |
| `app/pages/Account/Tabs/AnalyticsTab/heatmapUtils.test.ts` | FEAT-ACCOUNT-015 (timezone date bucketing, leap years, quantile intensity scaling, rolling 365-day & year grids, streaks, peak day) |
| `app/pages/Account/Tabs/AnalyticsTab/analyticsUtils.test.ts` | FEAT-ACCOUNT-015 (Top Modules / dApps aggregation & branding enrichment, Top Counterparties directional counts & shares, Gas & Activity rolling/year series, account vs transaction gas source fallback, adaptive APT formatting) |
| `app/pages/Account/Tabs/AnalyticsTab/AnalyticsTab.test.tsx` | FEAT-ACCOUNT-015 (Analytics tab & all 4 sub-tabs: Transaction Heatmap, Top Modules / dApps, Top Counterparties, Gas & Activity — unsupported network, loading, error/retry, empty states, KPIs, calendar cells, keyboard nav, charts, bounded sampling disclosure) |
| `app/pages/Account/utils/portfolioUsd.test.ts` | FEAT-ACCOUNT-002 (Mainnet Total Portfolio USD calculation, verified/recognized inclusion, unverified/spam/banned exclusion, CoinGecko APT fallback price, per-asset % share) |
| `app/pages/Account/BalanceCard.test.tsx` | FEAT-ACCOUNT-002 (BalanceCard immediate APT balance render, progressive Total Portfolio USD display & skeleton on Mainnet, tab-aware `maxPages` cap & `+` partial indicator, clean omission on Testnet/Devnet) |
| `app/api/hooks/useGetAccountCoins.test.tsx` | FEAT-ACCOUNT-002 / FEAT-ACCOUNT-007 (single-request non-zero coin fetching, non-`coins` 1-page cap with full-cache seeding & page-1 reuse on expansion, bounded concurrency and page cap on full coin pagination) |
| `app/pages/Account/hooks/useIsDaaAccount.test.ts` | FEAT-ACCOUNT-001 (skipping Indexer GraphQL DAA probe while layout is unsettled, for Objects/Tokens/Multisigs, when `sequence_number === "0"`, and for stateless accounts without sent transactions; detecting Solana/Ethereum DAA accounts) |
| `app/api/index.view.test.ts` | FEAT-RATELIMIT-002 (`view()` normalized `ResponseError` mapping for HTTP 429/400/404 and non-numeric `ledgerVersion` handling) |
| `app/api/hooks/useGetTableItemData.test.ts` | FEAT-TXN-006 (`useGetTableItemsMetadata` deterministic sorted query key without mutating caller's `handles` array) |
| `app/pages/Validators/Delegation/hooks/useValidatorDelegationData.test.ts` | FEAT-VALIDATORS-002 (network-scoped `validatorCommisionAndState` and `batchUserStakes` query keys without `AptosClient` instances) |
| `app/pages/Token/Tabs/OverviewTab.test.tsx` | FEAT-TOKEN-001 (NFT `token_uri` metadata `useQuery` caching, 8 s timeout abort, and skipping `<img>` fallback on 4xx/5xx) |
| `app/api/hooks/useGetAccountAllTransactions.test.tsx` | FEAT-ACCOUNT-006 (account transactions version/count hook error exposure, retry refetch, and non-array guard) |
| `app/api/hooks/useGetANS.test.tsx` | FEAT-SEARCH-002 (micro-batched `BatchAnsNames` GraphQL reverse lookup, validator primary-only handling, negative miss caching, network-namespaced positive cache keys, 429/5xx non-poisoning, and non-429 single-address fallback) |
| `app/api/hooks/useGetPrice.test.ts` | FEAT-ACCOUNT-001 / FEAT-DATA-001 (CoinGecko price `localStorage` cache, `Retry-After` 429 cooldown, stale-cache fallback) |
| `app/api/hooks/useGetCoinMarketData.test.ts` | FEAT-DATA-001 / FEAT-RATELIMIT-002 (CoinGecko market data 20-min `localStorage` cache, shared 429 cooldown with `useGetPrice`, immediate break on 429, stale fallback) |
| `app/api/hooks/useGetTPSByBlockHeight.test.tsx` | FEAT-ANALYTICS-001 (TPS block queries gated until `currentBlockHeight >= 600` with 5-min ephemeral `gcTime`) |
| `app/api/createClient.test.ts` | FEAT-TXN-014 (`AptosConfig` sets `archivalFallback: false` so fullnode 410 seeds `prunedWatermarkCache` and recovers via uncredentialed archive without intermediate 401) |
| `app/api/hooks/useGetAssetMetadata.test.tsx` | FEAT-COIN-001 / FEAT-FA-001 (`useGetCoinMetadata` extracts module address `coinType.split("::")[0]` and asset metadata/supply hooks enforce `enabled` guards) |
| `app/pages/Account/Components/csvExportHelpers.test.ts` | FEAT-ACCOUNT-006 (CSV export fail-fast on 4xx, `Retry-After` + 3-strike circuit breaker on 429, `AbortSignal` cancellation) |
| `app/api/hooks/useGetDecibelMarketName.test.ts` | FEAT-TXN-005 (network-scoped Decibel contract selection and rethrowing 429/5xx so `staleTime: Infinity` is not poisoned) |
| `app/api/hooks/useAccountHasConfidentialStores.test.ts` | FEAT-ACCOUNT-002 (confidential store `/v1/view` concurrency cap at 5) |
| `app/api/hooks/useGetMostRecentBlocks.test.ts` | FEAT-BLOCK-001 (recent blocks cache reuse and individual `["block", height, false, networkValue]` population) |
| `app/router.test.ts` | FEAT-ROUTING-005 (QueryClient global defaults, non-retryable 4xx/429 guard, `Retry-After` backoff, SSR React Query dehydration/hydration and JSON-serializability filtering) |
| `app/api/queries.test.ts` | FEAT-TXN-015 / FEAT-BLOCK-001 (immutable `Infinity` staleTime for committed transactions, finalized blocks, and versioned resources; `networkKey` scoping across query option factories and bounded `blocksQueryOptions` concurrency) |
| `app/components/Table/VerifiedCell.lazy.test.ts` | FEAT-ACCOUNT-002 (skipping redundant `paired_coin` RPC lookups for already-verified/native/banned FAs and scoping confidential store probes to active verification filter) |
| `app/pages/Account/Components/AccountAllTransactions.test.tsx` | FEAT-ACCOUNT-006 (account transactions GraphQL error state with retry action instead of silent empty table) |
| `app/pages/Account/hooks/useAccountPageLayout.test.ts` | FEAT-ACCOUNT-013 (layout 404s vs hard errors, derived flags), FEAT-ACCOUNT-004 (object redirect gating), FEAT-ACCOUNT-014 (not-found-on-network detection, non-404 errors excluded) |
| `app/pages/Account/Components/NetworkNotFoundNotice.test.tsx` | FEAT-ACCOUNT-014 (switch buttons list other public networks; switching sets the network and navigates with `search: {network}`) |
| `app/pages/Transactions/isSystemTransaction.test.ts` | FEAT-TXLIST-003 (system-row placeholder applies to chain-generated types only, never user/pending) |
| `app/api/transactionConcurrency.test.ts` | FEAT-TXLIST-003 / FEAT-RATELIMIT-002 (`AbortSignal`-aware FIFO concurrency limiter capping parallel `getTransaction` REST calls at 6) |
| `app/api/hooks/useGetUserTransactionSummaries.test.ts` | FEAT-TXLIST-003 / FEAT-ACCOUNT-006 (batched Indexer GraphQL summary query builder, counterparty/gas/PQ-signature reconstruction, chunk saturation & edge-case REST fallback omission) |
| `app/pages/Transactions/Components/TokenTransferDisplay.test.tsx` | FEAT-TXLIST-003 / FEAT-ACCOUNT-006 (`TokenTransferDisplay` rendering verified transfers from batched `indexerActivities` and skipping Panora coin-list fetch when empty) |
| `app/pages/Transactions/UserTransactionsTable.test.tsx` | FEAT-TXLIST-003 / FEAT-ACCOUNT-006 (`UserTransactionsTable` zero-REST batched GraphQL rendering, loading skeletons, per-row REST fallback for omitted/error/non-GraphQL rows, mobile detail dialog) |
| `app/pages/layout/Search/SearchInput.test.tsx` | FEAT-SEARCH-001 (helper text with ANS tooltip renders without block-in-`<p>` nesting) |
| `app/pages/Account/utils/accountInfo.test.ts` | FEAT-ACCOUNT-010 (stateless account info: auth key = address, sequence number 0, only when the address holds funds or has sent a transaction; on-chain Account resource wins), FEAT-ACCOUNT-013 (missing Account resource is not a page error) |
| `app/api/prefetchEntityPages.test.ts` | FEAT-ACCOUNT-013 (layout resources before full resource list, `tab: "modules"` skipping txns/resources, SSR no-op guard), FEAT-TXN-015 (non-blocking transaction prefetch and SSR no-op guard), FEAT-BLOCK-001 / FEAT-ROUTING-005 (awaited SSR/client `loadBlockPageData`, localnet SSR skip, invalid height guard) |
| `app/pages/Account/Tabs/ModulesTab/Contract.test.ts` | FEAT-MODULES-001 (contract result utilities, copy serialization) |
| `app/pages/Account/Error.test.tsx` | FEAT-MODULES-008 (`AccountError` optional NOT_FOUND title/message) |
| `app/pages/layout/Search/searchConstants.test.ts` | FEAT-SEARCH-001 (shared input tokens: placeholder, helper text, debounce, font, icon color), FEAT-SEARCH-003 (result-row type chip colors and labels) |
| `app/pages/layout/Search/searchUtils.test.ts` | FEAT-SEARCH-003 (fallback address results, account/object/address single-group merge), FEAT-SEARCH-002 (pruned hash search via archival) |
| `app/pages/layout/Search/searchDetection.test.ts` | FEAT-SEARCH-002 (all input type detection: ANS, struct, numeric including grouped integers, hex, address, emoji, generic) |
| `app/pages/layout/Search/searchFiltering.test.ts` | FEAT-SEARCH-003 (result filtering/deduplication, grouping with headers and type ordering) |
| `app/pages/layout/Search/searchHelpers.test.ts` | FEAT-SEARCH-001 (normalization, cache keys), FEAT-SEARCH-002 (label lookup, coin lookup), FEAT-SEARCH-003 (definitiveResult) |
| `app/lib/networks.test.ts` | FEAT-NETWORK-001 (network config, hidden networks, localnet), FEAT-FLAGS-003 (feature labels) |
| `app/lib/graphqlSupport.test.ts` | FEAT-FLAGS-001 (GraphQL URI per network), FEAT-COIN-001/FEAT-FA-001 (tab gating logic) |
| `app/lib/validators.test.ts` | FEAT-NETWORK-001 (network name validation), FEAT-FLAGS-003 (feature name validation), well-known constants |
| `app/utils/routeRedirects.test.ts` | FEAT-ACCOUNT-012 (entity default tab redirects for all route types), FEAT-TXN-008 (legacy overview tab rewrite to `overview`), FEAT-TOKEN-004 (legacy numeric redirect), FEAT-VALIDATORS-006 (validators/validators-enhanced redirects, `enhanced_delegation` → `delegation`), FEAT-SEARCH-001 (header search navigation), FEAT-WALLET-002 (wallet network mismatch), FEAT-ACCOUNT-002 (DeFi portfolio URLs) |
| `app/utils/walletNetwork.test.ts` | FEAT-WALLET-002 (loopback RPC + `custom` vs explorer `local` for non-Petra) |
| `app/context/wallet-adapter/mlDsa44WalletAdapter.test.ts` | FEAT-WALLET-001 / FEAT-WALLET-002 (ML-DSA-44 BCS registry registration via `@aptos-labs/wallet-adapter-react`, `AnyPublicKey`/`MultiKey`/`AccountAuthenticator` deserialization, and ML-DSA-44 simulation transaction building) |
| `app/utils/rateLimiter.test.ts` | FEAT-RATELIMIT-002 (rate limit error detection, URL endpoint extraction) |
| `app/utils/utilsCoverage.test.ts` | FEAT-ROUTING-003 (isValidStruct), FEAT-TXN-002 (sortTransactions), FEAT-WALLET-001 (sortPetraFirst), FEAT-MODULES-004 (bytecode size), FEAT-MODULES-001 (param names, function line numbers, gzip `transformCode`), isValidUrl, assertNever |
| `app/data/bannedCollections.test.ts` | FEAT-ACCOUNT-008 (scam collection detection: registry shape, hex keys, reason strings) |
| `app/data/knownAddresses.test.ts` | FEAT-DATA-002 (known address system: labels, branding, fallback), FEAT-DATA-005 (emojicoin registry address) |
| `app/pages/Validators/validatorTabs.test.ts` | FEAT-VALIDATORS-001 (tab enum values, uniqueness, retired enhanced_delegation title) |
| `app/pages/Analytics/analyticsGate.test.ts` | FEAT-ANALYTICS-001 (mainnet gate), FEAT-ANALYTICS-005 (GCS data URL) |
| `app/hooks/localnetDetection.test.ts` | FEAT-CHROME-005 (localnet URL shape: localhost, port, path) |
| `app/hooks/useIsStandalonePWA.test.ts` | FEAT-PWA-002 (PWA standalone detection: display-mode, window-controls-overlay, iOS `navigator.standalone`, runtime change events) |
| `app/hooks/useIsInIframe.test.ts` | FEAT-PWA-002 (`detectIsInIframe` helper: SSR fallback, top-level browsing context, same-origin frame, cross-origin frame `window.top` access throws) |
| `app/components/layout/sharePage.test.ts` | FEAT-PWA-002 (Web Share helper: navigator.share success, AbortError cancellation, clipboard fallback, error paths) |
| `app/api/hooks/useGoogleTagManager.test.ts` | FEAT-TELEMETRY-001 (GTM event name constants) |
| `app/components/PageNumberPagination.test.tsx` | FEAT-ACCOUNT-006 / FEAT-TXN-001 (URL-driven `?page=` round-trip: writes new page on click, preserves filter + network params, drops `?page=1` for canonical URLs, no-ops on current page, fires analytics callback) |
| `app/api/hooks/useFunctionFilter.test.ts` | FEAT-ACCOUNT-006 / FEAT-TXN-001 (entry-function filter: read from `fn_addr` / `fn_module` / `fn_name`, legacy `?fn=` migration, cascade clear, reset `?page=` and `?start=` on filter change, full clear preserves unrelated params) |

## Appendix C: Remaining Test Coverage Gaps

Features that require React component rendering, async I/O mocking, or extraction of currently file-private logic to be fully testable. Most pure-function paths are now covered.

### Requires Component / Integration Testing

| Feature ID | Feature | Blocker |
|------------|---------|---------|
| FEAT-TXLIST-001 | User vs All toggle | Needs component render to test `?type=` → correct child component |
| FEAT-NETWORK-002 | Network preserved on nav | Custom `Link` / `useNavigate` wrapper requires router context |
| FEAT-CHROME-002 | Footer cache clear | Integration test with localStorage |
| FEAT-VALIDATORS-004 | Map geo data grouping | Needs component render or extraction of `useGetValidatorSetGeoData` logic |

### Requires Extraction of File-Private Logic

| Feature ID | Feature | Blocker |
|------------|---------|---------|
| FEAT-TXN-009 | Transaction actions parsing — per-protocol DEX/LSD event parsers | Parsers (`parseThalaSwapV1Event`, `parseLiquidswapV0Event`, etc.) are module-private in `UserTransactionOverviewTab.tsx`; extract to a dedicated module to unit test |
| FEAT-TXN-005 | Script bytecode decompiler trigger | `ScriptBytecodeDecompiler` is a React component; trigger condition (payload type check) is inline |
| FEAT-ROUTING-002 | Hash-to-path and old-hostname redirects | `useHashToPathRedirect`, `useOldUrlRedirect` are React hooks in root layout |

### Would Benefit from Async/Timer Mocking

| Feature ID | Feature | Blocker |
|------------|---------|---------|
| FEAT-DATA-001 | CoinGecko batch delay logic | Async with 1500ms inter-batch delays; needs fake timers |
| FEAT-RATELIMIT-002 | `retryWithBackoff` / `withRateLimit` full flow | Async with random jitter; needs mocked `Math.random` + fake timers |
