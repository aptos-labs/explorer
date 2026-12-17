import {Alert, Grid, Skeleton, Stack} from "@mui/material";
import {useParams} from "@tanstack/react-router";
import {useGetBlockByHeight} from "../../api/hooks/useGetBlock";
import {
  ContentRowsSkeleton,
  TabStripSkeleton,
} from "../../components/PageLoadSkeletons";
import {useTranslation} from "../../i18n";
import PageHeader from "../layout/PageHeader";
import BlockError from "./Error";
import BlockTabs from "./Tabs";
import BlockTitle from "./Title";

export default function BlockPage() {
  const {t} = useTranslation();
  const params = useParams({strict: false}) as {
    height?: string;
    tab?: string;
  };
  const height = params?.height;
  const actualHeight = parseInt(height ?? "", 10);

  const {data, isLoading, error, refetch} = useGetBlockByHeight({
    height: actualHeight,
  });

  return (
    <Grid container spacing={1}>
      <PageHeader />
      <Grid size={{xs: 12}}>
        {isLoading ? (
          <Stack direction="column" spacing={3} sx={{marginTop: 2}}>
            <Stack direction="column" spacing={2} sx={{marginX: 1}}>
              <Skeleton variant="text" width={180} height={44} />
              <Skeleton variant="rounded" width={140} height={34} />
            </Stack>
            <TabStripSkeleton count={2} />
            <ContentRowsSkeleton rows={8} />
          </Stack>
        ) : error ? (
          <BlockError
            error={error}
            height={height ?? ""}
            onRetry={() => {
              void refetch();
            }}
          />
        ) : !data ? (
          <Alert severity="error" sx={{mt: 2}}>
            {t("notFound.blockLoadBody", {height: height ?? ""})}
            <br />
            {t("common.tryAgainLater")}
          </Alert>
        ) : (
          <Stack
            direction="column"
            spacing={3}
            sx={{
              marginTop: 2,
            }}
          >
            <BlockTitle height={actualHeight} pathTab={params.tab} />
            <BlockTabs data={data} />
          </Stack>
        )}
      </Grid>
    </Grid>
  );
}
