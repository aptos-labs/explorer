import {createFileRoute} from "@tanstack/react-router";
import {loadBlockPageData} from "../api/prefetchEntityPages";
import {PagePending} from "../components/NavigationPending";
import BlockPage from "../pages/Block/Index";

// Primary route for block with tab in path
export const Route = createFileRoute("/block/$height/$tab")({
  // Await block data on navigation/SSR so it dehydrates into the client QueryClient
  loader: ({params, context, location}) =>
    loadBlockPageData({
      height: params.height,
      queryClient: context.queryClient,
      search:
        typeof location.search === "string"
          ? location.search
          : location.searchStr,
    }),
  pendingComponent: PagePending,
  component: BlockPage,
});
