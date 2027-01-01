import {createFileRoute, Outlet, redirect} from "@tanstack/react-router";
import {rewriteAccountTab} from "../utils/routeRedirects";

// Layout route for /account/:address/*
// Handles backward compatibility redirects from query params to path-based tabs
export const Route = createFileRoute("/account/$address")({
  beforeLoad: ({params, search, location}) => {
    const searchParams = search as {
      tab?: string;
      modulesTab?: string;
      network?: string;
    };

    // Check if we're on the exact /account/:address path (no child route)
    // by looking at the pathname - if it ends with just the address, redirect
    const pathSegments = location.pathname.split("/").filter(Boolean);
    const isExactMatch = pathSegments.length === 2; // ["account", "address"]

    // If there's a tab query param, redirect to path-based route
    if (searchParams?.tab) {
      const {tab: _tab, ...restSearch} = search as Record<string, unknown>;
      throw redirect({
        to: "/account/$address/$tab",
        params: {
          address: params.address,
          tab: rewriteAccountTab(searchParams.tab),
        },
        search: Object.keys(restSearch).length > 0 ? restSearch : undefined,
      });
    }
    // If there's a modulesTab query param, redirect to modules tab
    if (searchParams?.modulesTab && isExactMatch) {
      throw redirect({
        to: "/account/$address/$tab",
        params: {address: params.address, tab: "modules"},
        search: {
          modulesTab: searchParams.modulesTab,
          ...(searchParams.network && {network: searchParams.network}),
        },
      });
    }
    // Default: redirect to "transactions" tab only if on exact path
    if (isExactMatch) {
      throw redirect({
        to: "/account/$address/$tab",
        params: {address: params.address, tab: "transactions"},
        search: searchParams?.network
          ? {network: searchParams.network}
          : undefined,
      });
    }
  },
  component: () => <Outlet />,
});
