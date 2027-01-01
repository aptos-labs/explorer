import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import {Box, IconButton, Link, Stack, Typography} from "@mui/material";
import {
  PageMetadata,
  type PageType,
} from "../../components/hooks/usePageMetadata";
import StyledTooltip from "../../components/StyledTooltip";
import TitleHashButton, {
  HashType,
  NameType,
} from "../../components/TitleHashButton";
import {useKnownAddressBranding, useKnownAddressName} from "../../data/hooks";
import {useNetworkName} from "../../global-config";
import {translateNetworkName, useTranslation} from "../../i18n";
import {truncateAddress} from "../../utils";
import {getAccountTabHeadLabel} from "./accountTabLabels";
import NetworkNotFoundNotice from "./Components/NetworkNotFoundNotice";
import {shouldProbeDaaAccount, useIsDaaAccount} from "./hooks/useIsDaaAccount";

type AccountTitleProps = {
  address: string;
  isMultisig?: boolean;
  isObject?: boolean;
  /** True when rendered under `/object/...` (not `/account/...`) */
  objectRoute?: boolean;
  /** Path tab segment (`transactions`, `coins`, …) when URL includes it */
  pathTab?: string;
  isDeleted?: boolean;
  isToken?: boolean;
  /** Address has no resources at all on the current network */
  notFoundOnNetwork?: boolean;
  /** True once layout resource probes have settled */
  layoutFetched?: boolean;
  /** On-chain `0x1::account::Account.sequence_number` when available */
  sequenceNumber?: string;
  /** For stateless accounts without an Account resource, whether any sent txn exists */
  hasSentTransactions?: boolean;
};

export default function AccountTitle({
  address,
  isMultisig = false,
  isToken = false,
  isObject = false,
  objectRoute = false,
  pathTab,
  isDeleted = false,
  notFoundOnNetwork = false,
  layoutFetched,
  sequenceNumber,
  hasSentTransactions,
}: AccountTitleProps) {
  const {t} = useTranslation();
  const isDAA = useIsDaaAccount(address, {
    enabled: shouldProbeDaaAccount({
      address,
      notFoundOnNetwork,
      isMultisig,
      isToken,
      isObject,
      layoutFetched,
      sequenceNumber,
      hasSentTransactions,
    }),
  });
  const knownBranding = useKnownAddressBranding(address);
  const knownLabel = useKnownAddressName(address);
  const networkName = useNetworkName();
  const networkLabel = translateNetworkName(networkName, t);

  let titleKind: "account" | "object" | "other" = "account";
  let title = t("pages.account.entity");
  let description = t("pages.account.description", {address});
  let pageType: PageType = "account";
  let keywords: string[] = ["account", "wallet", "address"];

  if (notFoundOnNetwork) {
    titleKind = "other";
    pageType = "object";
    title = t("pages.account.notFoundOnNetworkTitle", {network: networkLabel});
    description = t("pages.account.notFoundOnNetworkBody", {
      network: networkLabel,
    });
    keywords = ["address", "network", "not found"];
  } else if (isMultisig) {
    titleKind = "other";
    title = t("pages.account.multisig");
    description = t("pages.account.multisigDescription", {address});
    keywords = ["multisig", "multi-signature", "account", "governance"];
  } else if (isToken) {
    titleKind = "other";
    pageType = "token";
    keywords = ["token", "NFT", "digital asset"];
    if (isDeleted) {
      title = t("pages.account.deletedTokenObject");
      description = t("pages.account.deletedTokenDescription", {address});
    } else {
      title = t("pages.account.tokenObject");
      description = t("pages.account.tokenDescription", {address});
    }
  } else if (isObject) {
    titleKind = "object";
    pageType = "object";
    if (isDeleted) {
      titleKind = "other";
      title = t("pages.account.deletedObject");
      description = t("pages.account.deletedObjectDescription", {address});
    } else {
      title = t("pages.account.object");
      description = t("pages.account.objectDescription", {address});
    }
    keywords = ["object", "resource", "move"];
  } else if (isDAA) {
    titleKind = "other";
    title = t("pages.account.daa");
    description = t("pages.account.daaDescription", {address});
    keywords = ["DAA", "derivable", "cross-chain", "account"];
  }

  if (knownLabel) {
    if (titleKind === "account") {
      title = t("pages.account.named", {name: knownLabel});
    } else if (titleKind === "object") {
      title = t("pages.account.namedObject", {name: knownLabel});
    }
  }

  if (
    knownBranding?.description &&
    !isMultisig &&
    !isToken &&
    !isObject &&
    !isDAA
  ) {
    description = `${knownBranding.description} ${description}`;
  }

  const displayAddr = truncateAddress(address);

  const tab = pathTab ?? "transactions";
  const tabHead = getAccountTabHeadLabel(pathTab, t);
  const trimmedAddress = address.trim();
  const canonicalPath = trimmedAddress
    ? objectRoute
      ? `/object/${trimmedAddress}/${tab}`
      : `/account/${trimmedAddress}/${tab}`
    : undefined;

  const metadataTitle =
    pathTab !== undefined
      ? `${tabHead} | ${title} ${displayAddr}`
      : `${title} ${displayAddr}`;

  const tabSpecificDescription =
    pathTab !== undefined && address && !isDeleted
      ? t("pages.account.tabMetaDescription", {
          tab: tabHead,
          kind: objectRoute
            ? t("pages.account.kindObject")
            : t("pages.account.kindAccount"),
          address,
        })
      : null;

  const metadataDescription =
    tabSpecificDescription !== null
      ? knownBranding?.description &&
        !isMultisig &&
        !isToken &&
        !isObject &&
        !isDAA
        ? `${knownBranding.description} ${tabSpecificDescription}`
        : tabSpecificDescription
      : description;

  return (
    <Stack
      direction="column"
      spacing={2}
      sx={{
        marginX: 1,
      }}
    >
      <PageMetadata
        title={metadataTitle}
        description={metadataDescription}
        type={pageType}
        keywords={keywords}
        {...(canonicalPath ? {canonicalPath} : {})}
      />
      <Typography variant="h3" component="h1">
        {title}
      </Typography>
      <Stack direction="row" spacing={1}>
        <TitleHashButton hash={address} type={HashType.ACCOUNT} />
        <TitleHashButton
          hash={address}
          type={HashType.NAME}
          nameType={NameType.LABEL}
        />
        <TitleHashButton
          hash={address}
          type={HashType.NAME}
          nameType={NameType.ANS}
        />
      </Stack>
      {notFoundOnNetwork && <NetworkNotFoundNotice />}
      {isDAA && (
        <Box sx={{mb: 4}}>
          <Box sx={{display: "flex", alignItems: "center", gap: 1, mb: 1}}>
            <Typography variant="body1">
              {t("pages.account.daaHeading")}
            </Typography>
            <StyledTooltip
              title={
                <Typography variant="body2">
                  {t("pages.account.daaLearnMore")}
                  <Link
                    href="https://aptos.dev/build/sdks/wallet-adapter/x-chain-accounts"
                    target="_blank"
                    rel="noopener noreferrer"
                    underline="none"
                  >
                    <Typography variant="body2" sx={{fontWeight: 600}}>
                      {t("pages.account.daaLearnMoreLink")}
                    </Typography>
                  </Link>
                </Typography>
              }
              arrow
            >
              <IconButton
                size="small"
                aria-label={t("pages.account.daaLearnMoreLink")}
                sx={{p: 0.25, color: "info.main"}}
              >
                <InfoOutlinedIcon sx={{fontSize: 18}} />
              </IconButton>
            </StyledTooltip>
          </Box>
          <Stack spacing={1}>
            <Typography variant="body1">
              {t("pages.account.daaDashboardIntro")}
            </Typography>
            <Link
              href="https://daadashboard.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              underline="none"
            >
              <Typography variant="body2" sx={{fontWeight: 600}}>
                {t("pages.account.daaDashboard")}
              </Typography>
            </Link>
          </Stack>
        </Box>
      )}
    </Stack>
  );
}
