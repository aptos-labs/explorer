import {createFileRoute, redirect} from "@tanstack/react-router";
import {loadAccountPagePrefetch} from "../api/prefetchEntityPages";
import AccountPage from "../pages/Account/Index";
import {
  resolveAccountTabRedirect,
  rewriteAccountTab,
} from "../utils/routeRedirects";

// Primary route for object with tab in path
export const Route = createFileRoute("/object/$address/$tab")({
  beforeLoad: ({params, search}) => {
    const target = resolveAccountTabRedirect(params.tab, search);
    if (!target) return;
    throw redirect({
      to: "/object/$address/$tab",
      params: {address: params.address, tab: target.tab},
      search: target.search,
      replace: true,
    });
  },
  loader: ({params, context, location}) =>
    loadAccountPagePrefetch({
      address: params.address,
      queryClient: context.queryClient,
      search: location.search,
      tab: rewriteAccountTab(params.tab),
    }),
  component: ObjectPage,
});

function ObjectPage() {
  // Render AccountPage with isObject=true to handle object-specific behavior
  return <AccountPage isObject={true} />;
}
