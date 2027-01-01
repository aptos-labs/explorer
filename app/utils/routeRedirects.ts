/**
 * Pure utility functions for route redirect logic.
 *
 * Extracted from route `beforeLoad` handlers so redirect decisions can be
 * unit tested without mounting the TanStack Router.
 */

import {allowsCustomNetworkForLocalExplorer} from "./walletNetwork";

export type EntityRedirectResult =
  | {kind: "tab"; tab: string; search: Record<string, string>}
  | {kind: "modules"; search: Record<string, string>}
  | {kind: "default"; tab: string; search: Record<string, string>}
  | {kind: "none"};

/**
 * Legacy transaction overview tab path segments. These used to be
 * type-specific (`userTxnOverview`, `blockMetadataOverview`, …) and are
 * rewritten to the shared `overview` tab.
 */
export const LEGACY_TXN_OVERVIEW_TABS = new Set([
  "userTxnOverview",
  "blockMetadataOverview",
  "blockEpilogueOverview",
  "stateCheckpointOverview",
  "pendingTxnOverview",
  "genesisTxnOverview",
  "validatorTxnOverview",
  "unknown",
]);

/** Rewrite a transaction `$tab` segment to the canonical path name. */
export function rewriteTxnTab(tab: string): string {
  return LEGACY_TXN_OVERVIEW_TABS.has(tab) ? "overview" : tab;
}

/** Retired duplicate of `/validators/delegation` (former "New Beta UI" tab). */
export const LEGACY_VALIDATORS_ENHANCED_DELEGATION_TAB =
  "enhanced_delegation" as const;

/** Rewrite a validators `$tab` segment to the canonical path name. */
export function rewriteValidatorsTab(tab: string): string {
  return tab === LEGACY_VALIDATORS_ENHANCED_DELEGATION_TAB ? "delegation" : tab;
}

/**
 * Feature flag controlling whether the Account / Object Analytics tab and its
 * direct `/account/:address/analytics` / `/object/:address/analytics` routes
 * are enabled. Set to `false` to hide the tab and redirect analytics URLs to
 * `transactions`.
 */
export const ACCOUNT_ANALYTICS_ENABLED: boolean = true;

/**
 * Rewrite an account or object `$tab` segment to the active tab name.
 * When `ACCOUNT_ANALYTICS_ENABLED` is `false`, `"analytics"` rewrites to `"transactions"`.
 */
export function rewriteAccountTab(
  tab: string,
  analyticsEnabled: boolean = ACCOUNT_ANALYTICS_ENABLED,
): string {
  if (!analyticsEnabled && tab === "analytics") {
    return "transactions";
  }
  return tab;
}

/**
 * Compute redirect target for `/account/$address/$tab` and `/object/$address/$tab`
 * when the requested tab must be rewritten (e.g. disabled `"analytics"` -> `"transactions"`).
 * Returns `null` when no redirect is needed.
 */
export function resolveAccountTabRedirect(
  tab: string,
  search: unknown,
  analyticsEnabled: boolean = ACCOUNT_ANALYTICS_ENABLED,
): {tab: string; search: Record<string, unknown> | undefined} | null {
  const rewritten = rewriteAccountTab(tab, analyticsEnabled);
  if (rewritten === tab) {
    return null;
  }
  const searchRecord =
    search && typeof search === "object"
      ? (search as Record<string, unknown>)
      : {};
  return {
    tab: rewritten,
    search: Object.keys(searchRecord).length > 0 ? searchRecord : undefined,
  };
}

export function resolveEntityRedirect(
  pathname: string,
  search: {tab?: string; modulesTab?: string; network?: string},
  defaultTab: string,
): EntityRedirectResult {
  const pathSegments = pathname.split("/").filter(Boolean);
  const isExactMatch = pathSegments.length === 2;

  if (search.tab) {
    return {
      kind: "tab",
      tab: search.tab,
      search: {
        ...(search.modulesTab && {modulesTab: search.modulesTab}),
        ...(search.network && {network: search.network}),
      },
    };
  }

  if (search.modulesTab && isExactMatch) {
    return {
      kind: "modules",
      search: {
        modulesTab: search.modulesTab,
        ...(search.network && {network: search.network}),
      },
    };
  }

  if (isExactMatch) {
    return {
      kind: "default",
      tab: defaultTab,
      search: search.network ? {network: search.network} : {},
    };
  }

  return {kind: "none"};
}

export function resolveTokenLegacyRedirect(
  tab: string,
  network?: string,
): {kind: "legacy"; propertyVersion?: string; network?: string} | null {
  if (/^\d+$/.test(tab)) {
    return {
      kind: "legacy",
      propertyVersion: tab !== "0" ? tab : undefined,
      network,
    };
  }
  return null;
}

export type ValidatorRedirectResult =
  | {kind: "redirect"; tab: string; network?: string}
  | {kind: "none"};

export function resolveValidatorsRedirect(
  pathname: string,
  search: {tab?: string; network?: string},
): ValidatorRedirectResult {
  const pathSegments = pathname.split("/").filter(Boolean);
  const isExactMatch = pathSegments.length === 1;

  if (search.tab) {
    return {
      kind: "redirect",
      tab: rewriteValidatorsTab(search.tab),
      network: search.network,
    };
  }

  if (isExactMatch) {
    return {kind: "redirect", tab: "all", network: search.network};
  }

  return {kind: "none"};
}

export function resolveValidatorsEnhancedRedirect(
  tab?: string,
  network?: string,
): {tab: string; network?: string} {
  return {tab: rewriteValidatorsTab(tab ?? "all"), network};
}

export function resolveHeaderSearchNavigation(trimmedInput: string): {
  kind: "txn" | "account";
  value: string;
} {
  if (/^0x[a-fA-F0-9]{64}$/.test(trimmedInput)) {
    return {kind: "txn", value: trimmedInput};
  }
  if (/^\d+$/.test(trimmedInput)) {
    return {kind: "txn", value: trimmedInput};
  }
  if (/^0x[a-fA-F0-9]+$/.test(trimmedInput)) {
    return {kind: "account", value: trimmedInput};
  }
  return {kind: "account", value: trimmedInput};
}

export function shouldBlockWalletSubmission(
  walletNetworkName: string | undefined,
  explorerNetworkName: string,
  walletName: string | undefined,
  walletRpcUrl?: string,
): boolean {
  if (walletName === "Google (AptosConnect)") {
    return false;
  }
  if (
    allowsCustomNetworkForLocalExplorer(
      walletName,
      walletNetworkName,
      walletRpcUrl,
      explorerNetworkName,
    )
  ) {
    return false;
  }
  return walletNetworkName?.toLowerCase() !== explorerNetworkName.toLowerCase();
}

export type PortfolioProvider = "lightscan" | "yieldai";

export function getPortfolioUrl(
  provider: PortfolioProvider,
  address: string,
): string {
  switch (provider) {
    case "lightscan":
      return `https://aptos.lightscan.one/portfolio/${address}`;
    case "yieldai":
      return `https://yieldai.app/portfolio/${address}`;
  }
}
