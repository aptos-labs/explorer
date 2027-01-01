// Covers FEAT-ACCOUNT-012, FEAT-ACCOUNT-015 — Account & Object tab route redirects when Analytics is disabled
import {isRedirect} from "@tanstack/react-router";
import {afterEach, describe, expect, it, vi} from "vitest";
import {Route as AccountAddressRoute} from "../routes/account.$address";
import {Route as AccountTabRoute} from "../routes/account.$address.$tab";
import {Route as ObjectAddressRoute} from "../routes/object.$address";
import {Route as ObjectTabRoute} from "../routes/object.$address.$tab";

const {mockLoadAccountPagePrefetch} = vi.hoisted(() => ({
  mockLoadAccountPagePrefetch: vi.fn((_args: unknown) => ({
    networkName: "mainnet",
  })),
}));

vi.mock("../pages/Account/Index", () => ({
  default: () => null,
}));

vi.mock("../api/prefetchEntityPages", () => ({
  loadAccountPagePrefetch: (args: unknown) => mockLoadAccountPagePrefetch(args),
}));

function runBeforeLoad(
  route: {options: {beforeLoad?: (args: never) => unknown}},
  args: Record<string, unknown>,
): {threw: boolean; value: unknown} {
  try {
    const value = route.options.beforeLoad?.(args as never);
    return {threw: false, value};
  } catch (err) {
    return {threw: true, value: err};
  }
}

function runLoader(
  route: {options: {loader?: unknown}},
  args: Record<string, unknown>,
): void {
  const loader = route.options.loader;
  if (typeof loader === "function") {
    (loader as (input: Record<string, unknown>) => unknown)(args);
  }
}

describe("FEAT-ACCOUNT-012 / FEAT-ACCOUNT-015 — Account & Object tab route redirects", () => {
  afterEach(() => {
    mockLoadAccountPagePrefetch.mockClear();
  });

  describe("/account/$address/$tab", () => {
    it("redirects /account/:address/analytics to transactions preserving network and search params", () => {
      const result = runBeforeLoad(AccountTabRoute, {
        params: {address: "0x1", tab: "analytics"},
        search: {network: "testnet", page: "2"},
      });

      expect(result.threw).toBe(true);
      expect(isRedirect(result.value)).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/account/$address/$tab",
        params: {address: "0x1", tab: "transactions"},
        search: {network: "testnet", page: "2"},
        replace: true,
      });
    });

    it("redirects /account/:address/analytics without search params cleanly", () => {
      const result = runBeforeLoad(AccountTabRoute, {
        params: {address: "0x1", tab: "analytics"},
        search: {},
      });

      expect(result.threw).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/account/$address/$tab",
        params: {address: "0x1", tab: "transactions"},
        search: undefined,
        replace: true,
      });
    });

    it("does not redirect active tabs and passes rewritten tab to prefetch loader", () => {
      const result = runBeforeLoad(AccountTabRoute, {
        params: {address: "0x1", tab: "transactions"},
        search: {network: "mainnet"},
      });
      expect(result.threw).toBe(false);

      runLoader(AccountTabRoute, {
        params: {address: "0x1", tab: "analytics"},
        context: {queryClient: {}},
        location: {search: {network: "mainnet"}},
      });
      expect(mockLoadAccountPagePrefetch).toHaveBeenCalledWith({
        address: "0x1",
        queryClient: {},
        search: {network: "mainnet"},
        tab: "transactions",
      });
    });
  });

  describe("/object/$address/$tab", () => {
    it("redirects /object/:address/analytics to transactions preserving network and search params", () => {
      const result = runBeforeLoad(ObjectTabRoute, {
        params: {address: "0x2", tab: "analytics"},
        search: {network: "devnet"},
      });

      expect(result.threw).toBe(true);
      expect(isRedirect(result.value)).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/object/$address/$tab",
        params: {address: "0x2", tab: "transactions"},
        search: {network: "devnet"},
        replace: true,
      });
    });

    it("does not redirect active object tabs and forwards rewritten tab to loader", () => {
      const result = runBeforeLoad(ObjectTabRoute, {
        params: {address: "0x2", tab: "info"},
        search: {},
      });
      expect(result.threw).toBe(false);

      runLoader(ObjectTabRoute, {
        params: {address: "0x2", tab: "analytics"},
        context: {queryClient: {}},
        location: {search: {}},
      });
      expect(mockLoadAccountPagePrefetch).toHaveBeenCalledWith({
        address: "0x2",
        queryClient: {},
        search: {},
        tab: "transactions",
      });
    });
  });

  describe("/account/$address and /object/$address ?tab= redirects", () => {
    it("rewrites /account/:address?tab=analytics to transactions while preserving search params", () => {
      const result = runBeforeLoad(AccountAddressRoute, {
        params: {address: "0x1"},
        search: {tab: "analytics", network: "testnet", page: "3"},
        location: {pathname: "/account/0x1"},
      });

      expect(result.threw).toBe(true);
      expect(isRedirect(result.value)).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/account/$address/$tab",
        params: {address: "0x1", tab: "transactions"},
        search: {network: "testnet", page: "3"},
      });
    });

    it("drops empty search when /account/:address?tab=analytics has no other params", () => {
      const result = runBeforeLoad(AccountAddressRoute, {
        params: {address: "0x1"},
        search: {tab: "analytics"},
        location: {pathname: "/account/0x1"},
      });

      expect(result.threw).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/account/$address/$tab",
        params: {address: "0x1", tab: "transactions"},
        search: undefined,
      });
    });

    it("rewrites /object/:address?tab=analytics to transactions while preserving search params", () => {
      const result = runBeforeLoad(ObjectAddressRoute, {
        params: {address: "0x2"},
        search: {tab: "analytics", network: "mainnet"},
        location: {pathname: "/object/0x2"},
      });

      expect(result.threw).toBe(true);
      expect(isRedirect(result.value)).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/object/$address/$tab",
        params: {address: "0x2", tab: "transactions"},
        search: {network: "mainnet"},
      });
    });

    it("drops empty search when /object/:address?tab=analytics has no other params", () => {
      const result = runBeforeLoad(ObjectAddressRoute, {
        params: {address: "0x2"},
        search: {tab: "analytics"},
        location: {pathname: "/object/0x2"},
      });

      expect(result.threw).toBe(true);
      expect((result.value as {options: unknown}).options).toMatchObject({
        to: "/object/$address/$tab",
        params: {address: "0x2", tab: "transactions"},
        search: undefined,
      });
    });

    it("handles modulesTab and exact-path default redirects on account and object routes", () => {
      const acctModules = runBeforeLoad(AccountAddressRoute, {
        params: {address: "0x1"},
        search: {modulesTab: "code", network: "testnet"},
        location: {pathname: "/account/0x1"},
      });
      expect(acctModules.threw).toBe(true);
      expect((acctModules.value as {options: unknown}).options).toMatchObject({
        to: "/account/$address/$tab",
        params: {address: "0x1", tab: "modules"},
        search: {modulesTab: "code", network: "testnet"},
      });

      const acctDefault = runBeforeLoad(AccountAddressRoute, {
        params: {address: "0x1"},
        search: {network: "mainnet"},
        location: {pathname: "/account/0x1"},
      });
      expect(acctDefault.threw).toBe(true);
      expect((acctDefault.value as {options: unknown}).options).toMatchObject({
        to: "/account/$address/$tab",
        params: {address: "0x1", tab: "transactions"},
        search: {network: "mainnet"},
      });

      const objModules = runBeforeLoad(ObjectAddressRoute, {
        params: {address: "0x2"},
        search: {modulesTab: "packages"},
        location: {pathname: "/object/0x2"},
      });
      expect(objModules.threw).toBe(true);
      expect((objModules.value as {options: unknown}).options).toMatchObject({
        to: "/object/$address/$tab",
        params: {address: "0x2", tab: "modules"},
        search: {modulesTab: "packages"},
      });

      const objDefault = runBeforeLoad(ObjectAddressRoute, {
        params: {address: "0x2"},
        search: {},
        location: {pathname: "/object/0x2"},
      });
      expect(objDefault.threw).toBe(true);
      expect((objDefault.value as {options: unknown}).options).toMatchObject({
        to: "/object/$address/$tab",
        params: {address: "0x2", tab: "transactions"},
        search: undefined,
      });

      const subRoute = runBeforeLoad(AccountAddressRoute, {
        params: {address: "0x1"},
        search: {},
        location: {pathname: "/account/0x1/info"},
      });
      expect(subRoute.threw).toBe(false);
    });
  });
});
