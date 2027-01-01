/**
 * Non-blocking prefetch for account and transaction detail pages.
 *
 * Loaders call these and return immediately so the route can paint skeletons.
 * Layout-defining account resources are issued first; the full resource list
 * waits until those probes settle so they don't contend for the first
 * connection window.
 */

import type {QueryClient} from "@tanstack/react-query";
import {getGraphqlURI, type NetworkName, networks} from "../lib/constants";
import {tryStandardizeAddress} from "../utils";
import {rewriteAccountTab} from "../utils/routeRedirects";
import type {AptosSdkClient} from "./aptosSdkClient";
import {getClientFromSearch, getNetworkFromSearch} from "./createClient";
import {
  ACCOUNT_TXN_PAGE_SIZE,
  accountTxnCountQueryOptions,
  accountTxnVersionsQueryOptions,
} from "./hooks/useGetAccountAllTransactions";
import {
  ACCOUNT_LAYOUT_RESOURCE_TYPES,
  accountResourceQueryOptions,
  accountResourcesQueryOptions,
  aptBalanceQueryOptions,
  blockQueryOptions,
  transactionQueryOptions,
} from "./queries";

export function tryStandardizeRouteAddress(
  raw: string | undefined,
): string | undefined {
  if (!raw || raw.endsWith(".apt")) return undefined;
  return tryStandardizeAddress(raw);
}

export type PrefetchAccountPageArgs = {
  queryClient: QueryClient;
  address: string;
  client: AptosSdkClient;
  networkName: NetworkName;
  networkValue: string;
  page?: number;
  tab?: string;
};

/**
 * Schedule account-page queries without awaiting them, scoped to the active tab.
 *
 * Order:
 * 1. Layout resources (Account / ObjectCore / Token / Multisig) — organize title, tabs, redirect
 * 2. Same tick: APT balance + transactions list (only when targeting the `transactions` tab)
 * 3. After layout probes settle: full resource list (only when targeting the `resources` tab)
 */
export function prefetchAccountPageData({
  queryClient,
  address,
  client,
  networkName,
  networkValue,
  page = 1,
  tab,
}: PrefetchAccountPageArgs): void {
  if (typeof window === "undefined") return;

  const layout = Promise.all(
    ACCOUNT_LAYOUT_RESOURCE_TYPES.map((resource) =>
      queryClient.prefetchQuery(
        accountResourceQueryOptions(address, resource, client, networkValue),
      ),
    ),
  );

  void queryClient.prefetchQuery(
    aptBalanceQueryOptions(address, client, networkValue),
  );

  const resolvedTab = tab ? rewriteAccountTab(tab) : undefined;
  const isTransactionsTab = !resolvedTab || resolvedTab === "transactions";
  if (isTransactionsTab && getGraphqlURI(networkName)) {
    const addr64 = tryStandardizeAddress(address) ?? address;
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const offset = (safePage - 1) * ACCOUNT_TXN_PAGE_SIZE;
    void queryClient.prefetchQuery(
      accountTxnCountQueryOptions(addr64, client, networkValue),
    );
    void queryClient.prefetchQuery(
      accountTxnVersionsQueryOptions(
        addr64,
        client,
        networkValue,
        ACCOUNT_TXN_PAGE_SIZE,
        offset,
      ),
    );
  }

  if (tab === "resources") {
    void layout.then(() => {
      void queryClient.prefetchQuery(
        accountResourcesQueryOptions(address, client, networkValue),
      );
    });
  }
}

export function prefetchTransactionPageData(
  queryClient: QueryClient,
  txnHashOrVersion: string,
  client: AptosSdkClient,
  networkValue: string,
): void {
  if (typeof window === "undefined") return;
  if (!txnHashOrVersion) return;
  void queryClient.prefetchQuery(
    transactionQueryOptions(txnHashOrVersion, client, networkValue),
  );
}

function searchRecord(search: unknown): Record<string, string | undefined> {
  if (typeof search === "string") {
    return Object.fromEntries(new URLSearchParams(search));
  }
  if (search && typeof search === "object") {
    const result: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(
      search as Record<string, unknown>,
    )) {
      if (typeof value === "string") {
        result[key] = value;
      } else if (typeof value === "number" || typeof value === "boolean") {
        result[key] = String(value);
      }
    }
    return result;
  }
  return {};
}

function routeParam(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Route-loader helper: start account prefetches and return immediately. */
export function loadAccountPagePrefetch(args: {
  address: unknown;
  queryClient: QueryClient;
  search: unknown;
  tab?: unknown;
}): {networkName: NetworkName} {
  const search = searchRecord(args.search);
  const networkName = getNetworkFromSearch(search);
  if (typeof window === "undefined") return {networkName};
  const client = getClientFromSearch(search);
  const networkValue = networks[networkName];
  const address = tryStandardizeRouteAddress(routeParam(args.address));
  const page = Number(search.page) || 1;
  const tab = typeof args.tab === "string" ? args.tab : undefined;
  if (address) {
    prefetchAccountPageData({
      queryClient: args.queryClient,
      address,
      client,
      networkName,
      networkValue,
      page,
      tab,
    });
  }
  return {networkName};
}

/** Route-loader helper: start transaction prefetch and return immediately. */
export function loadTransactionPagePrefetch(args: {
  txnHashOrVersion: unknown;
  queryClient: QueryClient;
  search: unknown;
}): {networkName: NetworkName} {
  const search = searchRecord(args.search);
  const networkName = getNetworkFromSearch(search);
  if (typeof window === "undefined") return {networkName};
  const client = getClientFromSearch(search);
  const networkValue = networks[networkName];
  prefetchTransactionPageData(
    args.queryClient,
    routeParam(args.txnHashOrVersion),
    client,
    networkValue,
  );
  return {networkName};
}

/**
 * Route-loader helper: await block data so SSR dehydrates it straight into the
 * client QueryClient (avoiding a duplicate full-block fetch on hydration).
 */
export async function loadBlockPageData(args: {
  height: unknown;
  queryClient: QueryClient;
  search: unknown;
}): Promise<Record<string, never>> {
  const search = searchRecord(args.search);

  // Server cannot reach the user's localhost; skip SSR fetch for localnet
  if (typeof window === "undefined" && search.network === "local") {
    return {};
  }

  const height = routeParam(args.height);
  if (!/^\d+$/.test(height) || !Number.isSafeInteger(Number(height))) {
    return {};
  }

  const client = getClientFromSearch(search);
  const networkName = getNetworkFromSearch(search);
  const networkValue = networks[networkName];

  try {
    await args.queryClient.ensureQueryData(
      blockQueryOptions(height, client, networkValue),
    );
  } catch {
    // Swallow loader errors so block-specific error UI handles them instead of
    // triggering the router error boundary.
  }

  return {};
}
