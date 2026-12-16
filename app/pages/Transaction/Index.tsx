import {Alert, Grid, Skeleton, Stack, Typography} from "@mui/material";
import {useParams} from "@tanstack/react-router";
import {toResponseError} from "../../api/client";
import {useGetTransaction} from "../../api/hooks/useGetTransaction";
import {isIndexerSourced} from "../../api/indexerTransaction";
import {PageMetadata} from "../../components/hooks/usePageMetadata";
import {
  ContentRowsSkeleton,
  TabStripSkeleton,
} from "../../components/PageLoadSkeletons";
import TitleHashButton, {HashType} from "../../components/TitleHashButton";
import {useTranslation} from "../../i18n";
import {truncateAddress} from "../../utils";
import {rewriteTxnTab} from "../../utils/routeRedirects";
import PageHeader from "../layout/PageHeader";
import TransactionError from "./Error";
import TransactionTabs from "./Tabs";
import TransactionTitle from "./Title";
import {getTransactionTabHeadLabel} from "./transactionTabMeta";

function TransactionPageSkeleton({
  urlTxnHashOrVersion,
  pathTab,
}: {
  urlTxnHashOrVersion: string;
  pathTab?: string;
}) {
  const {t} = useTranslation();
  const tab = rewriteTxnTab(pathTab ?? "overview");
  const tabHead = getTransactionTabHeadLabel(tab, t);
  const displayId = truncateAddress(urlTxnHashOrVersion);

  return (
    <Stack
      direction="column"
      spacing={4}
      sx={{marginTop: 2}}
      aria-busy="true"
      aria-label={t("common.loadingTransaction")}
    >
      <Stack direction="column" spacing={2} sx={{marginX: 1}}>
        <PageMetadata
          title={t("txn.metaTitle", {
            tab: tabHead,
            entity: t("txn.entity"),
            id: displayId,
          })}
          description={t("txn.metaDescription", {
            tab: tabHead.toLowerCase(),
            id: urlTxnHashOrVersion,
          })}
          type="transaction"
          keywords={["transaction", "tx"]}
          canonicalPath={`/txn/${urlTxnHashOrVersion}/${tab}`}
        />
        <Typography variant="h3" component="h1">
          {t("txn.entity")}
        </Typography>
        {urlTxnHashOrVersion ? (
          <TitleHashButton
            hash={urlTxnHashOrVersion}
            type={HashType.TRANSACTION}
          />
        ) : (
          <Skeleton variant="rounded" width={220} height={36} />
        )}
        <Skeleton variant="rounded" width={140} height={28} />
      </Stack>
      <TabStripSkeleton />
      <ContentRowsSkeleton rows={10} />
    </Stack>
  );
}

export default function TransactionPage() {
  const {t} = useTranslation();
  const params = useParams({strict: false}) as {
    txnHashOrVersion?: string;
    tab?: string;
  };
  const txnHashOrVersion = params?.txnHashOrVersion ?? "";

  const {isPending, data, error, refetch} = useGetTransaction(txnHashOrVersion);

  return (
    <Grid container>
      <PageHeader />
      <Grid size={{xs: 12}}>
        {error ? (
          <TransactionError
            error={toResponseError(error)}
            txnHashOrVersion={txnHashOrVersion}
            onRetry={() => {
              void refetch();
            }}
          />
        ) : isPending ? (
          <TransactionPageSkeleton
            urlTxnHashOrVersion={txnHashOrVersion}
            pathTab={params.tab}
          />
        ) : !data ? (
          <Alert severity="error">
            {t("notFound.transactionLoadBody", {id: txnHashOrVersion})}
            <br />
            {t("common.tryAgainLater")}
          </Alert>
        ) : (
          <Stack
            direction="column"
            spacing={4}
            sx={{
              marginTop: 2,
            }}
          >
            {isIndexerSourced(data) && (
              <Alert severity="info">
                This transaction was reconstructed from indexer data because the
                fullnode has pruned it. Payload arguments, events, hashes, and
                some write-set changes may be missing. Balance changes still
                load from the indexer when available.
              </Alert>
            )}
            <TransactionTitle
              transaction={data}
              urlTxnHashOrVersion={txnHashOrVersion}
              pathTab={params.tab}
            />
            <TransactionTabs transaction={data} />
          </Stack>
        )}
      </Grid>
    </Grid>
  );
}
