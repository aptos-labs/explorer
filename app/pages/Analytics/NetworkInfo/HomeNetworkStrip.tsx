import {Box, Grid, Paper, Skeleton, Typography, useTheme} from "@mui/material";
import {useQuery} from "@tanstack/react-query";
import {getLedgerInfo} from "../../../api";
import {useGetInMainnet} from "../../../api/hooks/useGetInMainnet";
import {useGetTPS} from "../../../api/hooks/useGetTPS";
import {useGetValidatorSet} from "../../../api/hooks/useGetValidatorSet";
import {useAptosClient, useNetworkValue} from "../../../global-config";
import {useTranslation} from "../../../i18n";
import {Link} from "../../../routing";
import {fontFamilyMono} from "../../../themes/typography";

interface StatTileProps {
  label: string;
  value: string | null;
  to: string;
}

function StatTile({label, value, to}: StatTileProps) {
  const theme = useTheme();
  return (
    <Paper
      component={Link}
      to={to}
      variant="outlined"
      sx={{
        display: "block",
        px: 2.25,
        py: 1.75,
        borderRadius: 2,
        textDecoration: "none",
        color: "inherit",
        backgroundColor: theme.palette.background.paper,
        borderColor: theme.palette.divider,
        transition: "border-color 150ms ease, background-color 150ms ease",
        "&:hover": {
          borderColor: theme.palette.primary.main,
          backgroundColor: theme.palette.action.hover,
        },
      }}
    >
      <Typography
        variant="caption"
        sx={{
          display: "block",
          color: "text.secondary",
          fontWeight: 500,
          letterSpacing: "0.02em",
          mb: 0.5,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {label}
      </Typography>
      {value === null ? (
        <Skeleton variant="text" width="70%" height={28} />
      ) : (
        <Typography
          variant="h6"
          component="div"
          sx={{
            fontFamily: fontFamilyMono,
            fontWeight: 600,
            fontSize: {xs: "1.05rem", sm: "1.15rem"},
            fontVariantNumeric: "tabular-nums",
            lineHeight: 1.3,
          }}
        >
          {value}
        </Typography>
      )}
    </Paper>
  );
}

export default function HomeNetworkStrip() {
  const {t, formatInteger} = useTranslation();
  const networkValue = useNetworkValue();
  const aptosClient = useAptosClient();
  const inMainnet = useGetInMainnet();

  const {data: ledgerData} = useQuery({
    queryKey: ["ledgerInfo", networkValue],
    queryFn: () => getLedgerInfo(aptosClient),
    refetchInterval: 10000,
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
      sx={{maxWidth: 980, mx: "auto", mb: 4}}
    >
      <Grid container spacing={2}>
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
