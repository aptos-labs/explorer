import {Box, Grid} from "@mui/material";
import {useQuery} from "@tanstack/react-query";
import {getLedgerInfo} from "../../../api";
import {useGetInMainnet} from "../../../api/hooks/useGetInMainnet";
import {useGetTPS} from "../../../api/hooks/useGetTPS";
import {useGetValidatorSet} from "../../../api/hooks/useGetValidatorSet";
import {StatTile} from "../../../components/ui";
import {useAptosClient, useNetworkValue} from "../../../global-config";
import {useTranslation} from "../../../i18n";

export default function HomeNetworkStrip() {
  const {t, formatInteger} = useTranslation();
  const networkValue = useNetworkValue();
  const aptosClient = useAptosClient();
  const inMainnet = useGetInMainnet();

  const {data: ledgerData} = useQuery({
    queryKey: ["ledgerInfo", networkValue],
    queryFn: () => getLedgerInfo(aptosClient),
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
    staleTime: 10000,
    gcTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });

  const {tps} = useGetTPS();
  const {numberOfActiveValidators} = useGetValidatorSet();

  const totalTxns = ledgerData?.ledger_version
    ? formatInteger(parseInt(ledgerData.ledger_version, 10))
    : null;
  const blockHeight = ledgerData?.block_height
    ? formatInteger(parseInt(ledgerData.block_height, 10))
    : null;
  const tpsText =
    tps != null ? formatInteger(Math.round(tps)) : ledgerData ? "-" : null;
  const validatorsText = numberOfActiveValidators
    ? formatInteger(numberOfActiveValidators)
    : null;

  return (
    <Box
      aria-label={t("pages.analytics.title")}
      sx={{maxWidth: 860, mx: "auto", mb: 4}}
    >
      <Grid container spacing={1.5}>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("chrome.nav.transactions")}
            value={totalTxns}
            to="/transactions"
          />
        </Grid>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("analytics.tps")}
            value={tpsText}
            to={inMainnet ? "/analytics" : "/transactions"}
          />
        </Grid>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("deployments.blockHeight")}
            value={blockHeight}
            to="/blocks"
          />
        </Grid>
        <Grid size={{xs: 6, md: 3}}>
          <StatTile
            label={t("analytics.activeValidators")}
            value={validatorsText}
            to="/validators"
          />
        </Grid>
      </Grid>
    </Box>
  );
}
