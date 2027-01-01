import {createFileRoute, redirect} from "@tanstack/react-router";
import {loadAccountPagePrefetch} from "../api/prefetchEntityPages";
import AccountPage from "../pages/Account/Index";
import {
  resolveAccountTabRedirect,
  rewriteAccountTab,
} from "../utils/routeRedirects";

// Primary route for account with tab in path
export const Route = createFileRoute("/account/$address/$tab")({
  beforeLoad: ({params, search}) => {
    const target = resolveAccountTabRedirect(params.tab, search);
    if (!target) return;
    throw redirect({
      to: "/account/$address/$tab",
      params: {address: params.address, tab: target.tab},
      search: target.search,
      replace: true,
    });
  },
  // Prefetch layout + first-tab data without blocking the skeleton page
  loader: ({params, context, location}) =>
    loadAccountPagePrefetch({
      address: params.address,
      queryClient: context.queryClient,
      search: location.search,
      tab: rewriteAccountTab(params.tab),
    }),
  component: AccountPage,
});
