import {
  AccountAddress,
  type AccountAddressInput,
  DeriveScheme,
  Hex,
  type HexInput,
  Network,
} from "@aptos-labs/ts-sdk";
import {
  Dangerous,
  DangerousOutlined,
  UnpublishedOutlined,
  Verified,
  VerifiedUser,
  Warning,
  WarningAmberOutlined,
} from "@mui/icons-material";
import VerifiedOutlined from "@mui/icons-material/VerifiedOutlined";
import {Box, Stack, useTheme} from "@mui/material";
// Using @noble/hashes for better ESM support in SSR (replaces js-sha3)
import {sha3_256} from "@noble/hashes/sha3.js";
import {useGetCoinList} from "../../api/hooks/useGetCoinList";
import {useGetFaPairedCoin} from "../../api/hooks/useGetFaPairedCoin";
import {
  EMOJICOIN_REGISTRY_ADDRESS,
  labsBannedAddresses,
  labsBannedTokenSymbols,
  labsBannedTokens,
  manuallyVerifiedTokens,
  nativeTokens,
} from "../../constants";
import {useNetworkName} from "../../global-config/GlobalConfig";
import {englishT, type TFunction, useTranslation} from "../../i18n";
import {getSemanticColors} from "../../themes/colors/aptosBrandColors";
import {tryStandardizeAddress} from "../../utils";
import StyledTooltip from "../StyledTooltip";
import {BUTTON_HEIGHT} from "../TitleHashButton";
import GeneralTableCell from "./GeneralTableCell";

type VerifiedCellProps = {
  id: string; // FA address or Coin Type
  known: boolean;
  isBanned?: boolean;
  isInPanoraTokenList?: boolean;
  banner?: boolean;
  symbol?: string;
};

export enum VerifiedType {
  NATIVE_TOKEN = "Native", // Native token e.g. APT
  LABS_VERIFIED = "Verified", // Specifically verified by labs
  COMMUNITY_VERIFIED = "Community Verified", // Verified by Panora
  RECOGNIZED = "Recognized", // In panora list but not verified
  UNVERIFIED = "Unverified", // Not in panora list, could be anything
  LABS_BANNED = "Banned", // Banned by labs
  COMMUNITY_BANNED = "Community Banned", // Banned by Panora
  DISABLED = "No Verification",
}

export function isBannedType(level: VerifiedType): boolean {
  return (
    level === VerifiedType.COMMUNITY_BANNED ||
    level === VerifiedType.LABS_BANNED
  );
}

export type VerifiedLevelInfo = {
  level: VerifiedType;
  reason?: string;
};

export function verifiedLevel(
  input: VerifiedCellProps,
  network: string,
): VerifiedLevelInfo {
  const isCoin = input?.id?.includes("::") ?? false;

  let emojicoinInfo: {coin: string; lp: string} | null = null;
  if (isCoin && input.symbol) {
    emojicoinInfo = getEmojicoinMarketAddressAndTypeTags({
      symbol: input.symbol,
    });
  }

  if (nativeTokens[input.id]) {
    return {
      level: VerifiedType.NATIVE_TOKEN,
    };
  } else if (manuallyVerifiedTokens[input.id]) {
    return {
      level: VerifiedType.LABS_VERIFIED,
    };
  } else if (labsBannedTokens[input.id]) {
    return {
      level: VerifiedType.LABS_BANNED,
      reason: labsBannedTokens[input.id],
    };
  } else if (input?.isBanned) {
    return {
      level: VerifiedType.COMMUNITY_BANNED,
      // TODO: Add a reason?
    };
  } else if (network !== Network.MAINNET) {
    // Everything below here is for Mainnet only
    return {
      level: VerifiedType.DISABLED,
      reason: "Verification only enabled for Mainnet",
    };
  } else if (isCoin && emojicoinInfo?.lp === input.id) {
    // Emojicoins are deterministic and therefore automatically verified
    return {
      level: VerifiedType.LABS_VERIFIED,
      reason: "Verified as an Emojicoin LP",
    };
  } else if (isCoin && emojicoinInfo?.coin === input.id) {
    // Emojicoins are deterministic and therefore automatically verified
    return {
      level: VerifiedType.LABS_VERIFIED,
      reason: "Verified as an Emojicoin",
    };
  } else if (isCoin && labsBannedAddresses[input.id.split("::")[0]]) {
    return {
      level: VerifiedType.LABS_BANNED,
      reason: labsBannedAddresses[input.id.split("::")[0]],
    };
  } else if (
    input.symbol &&
    labsBannedTokenSymbols[input.symbol.toUpperCase() ?? ""]
  ) {
    return {
      level: VerifiedType.LABS_BANNED,
      reason: labsBannedTokenSymbols[input.symbol.toUpperCase() ?? ""],
    };
  } else if (input?.isInPanoraTokenList) {
    return {
      level: VerifiedType.COMMUNITY_VERIFIED,
    };
  } else if (input?.known) {
    return {
      level: VerifiedType.RECOGNIZED,
    };
  }

  return {
    level: VerifiedType.UNVERIFIED,
  };
}

export function verifiedLevelMessageKey(level: VerifiedType): string {
  switch (level) {
    case VerifiedType.NATIVE_TOKEN:
      return "verified.level.native";
    case VerifiedType.LABS_VERIFIED:
      return "verified.level.labs";
    case VerifiedType.COMMUNITY_VERIFIED:
      return "verified.level.community";
    case VerifiedType.RECOGNIZED:
      return "verified.level.recognized";
    case VerifiedType.UNVERIFIED:
      return "verified.level.unverified";
    case VerifiedType.LABS_BANNED:
      return "verified.level.labsBanned";
    case VerifiedType.COMMUNITY_BANNED:
      return "verified.level.communityBanned";
    case VerifiedType.DISABLED:
      return "verified.level.disabled";
  }
}

export function getVerifiedMessageAndIcon(
  level: VerifiedType,
  reason?: string,
  t: TFunction = englishT,
) {
  let tooltipMessage = "";
  let icon = null;
  switch (level) {
    case VerifiedType.NATIVE_TOKEN:
      tooltipMessage = t("verified.tooltip.native");
      icon = <VerifiedUser fontSize="small" color="info" />;
      break;
    case VerifiedType.LABS_VERIFIED:
      tooltipMessage = reason
        ? t("verified.tooltip.labsReason", {reason})
        : t("verified.tooltip.labs");
      icon = <Verified fontSize="small" color="info" />;
      break;
    case VerifiedType.COMMUNITY_VERIFIED:
      tooltipMessage = t("verified.tooltip.community");
      icon = <VerifiedOutlined fontSize="small" color="info" />;
      break;
    case VerifiedType.RECOGNIZED:
      tooltipMessage = t("verified.tooltip.recognized");
      icon = <Warning fontSize="small" color="secondary" />;
      break;
    case VerifiedType.UNVERIFIED:
      tooltipMessage = t("verified.tooltip.unverified");
      icon = <WarningAmberOutlined fontSize="small" color="warning" />;
      break;
    case VerifiedType.COMMUNITY_BANNED:
      tooltipMessage = t("verified.tooltip.communityBanned");
      icon = <DangerousOutlined fontSize="small" color="error" />;
      break;
    case VerifiedType.LABS_BANNED:
      tooltipMessage = reason
        ? t("verified.tooltip.labsBannedReason", {reason})
        : t("verified.tooltip.labsBanned");
      icon = <Dangerous fontSize="small" color="error" />;
      break;
    case VerifiedType.DISABLED:
      tooltipMessage = reason
        ? t("verified.tooltip.disabledReason", {reason})
        : t("verified.tooltip.disabled");
      icon = <UnpublishedOutlined fontSize="small" color="disabled" />;
  }
  return {tooltipMessage, icon};
}

export function needsPairedCoinVerificationLookup(
  data: VerifiedCellProps,
  networkName: string,
): boolean {
  const isCoin = data?.id?.includes("::") ?? false;
  if (isCoin) return false;
  const direct = verifiedLevel(data, networkName);
  return (
    direct.level === VerifiedType.UNVERIFIED ||
    direct.level === VerifiedType.RECOGNIZED
  );
}

export function resolvePairedCoinFromCoinList(
  faId: string,
  coinList:
    | readonly {faAddress?: string | null; tokenAddress?: string | null}[]
    | undefined,
): {known: boolean; pairedCoin: string | null} {
  if (!coinList) {
    return {known: false, pairedCoin: null};
  }
  const standardizedFa = tryStandardizeAddress(faId);
  if (!standardizedFa) {
    return {known: false, pairedCoin: null};
  }
  const matched = coinList.find(
    (desc) =>
      desc.faAddress &&
      tryStandardizeAddress(desc.faAddress) === standardizedFa,
  );
  if (!matched) {
    return {known: false, pairedCoin: null};
  }
  return {known: true, pairedCoin: matched.tokenAddress ?? null};
}

export function VerifiedAsset({data}: {data: VerifiedCellProps}) {
  const theme = useTheme();
  const {t} = useTranslation();
  const networkName = useNetworkName();

  const isCoin = data?.id?.includes("::") ?? false;
  const shouldLookupPairedCoin = needsPairedCoinVerificationLookup(
    data,
    networkName,
  );

  const {data: coinList, isLoading: isCoinListLoading} = useGetCoinList({
    enabled: shouldLookupPairedCoin,
  });
  const panoraLookup = resolvePairedCoinFromCoinList(data.id, coinList?.data);

  const {isLoading: isPairedCoinLoading, data: rpcPairedCoin} =
    useGetFaPairedCoin(data.id, {
      enabled:
        shouldLookupPairedCoin && !isCoinListLoading && !panoraLookup.known,
    });
  const pairedCoin = panoraLookup.known
    ? panoraLookup.pairedCoin
    : rpcPairedCoin;
  const isLoading =
    shouldLookupPairedCoin &&
    (isCoinListLoading || (!panoraLookup.known && isPairedCoinLoading));

  let {level, reason}: VerifiedLevelInfo = {
    level: VerifiedType.UNVERIFIED,
    reason: undefined,
  };
  if (shouldLookupPairedCoin && !isCoin && pairedCoin && coinList) {
    const matchedCoin = coinList.data.find(
      (desc) => desc.tokenAddress === pairedCoin,
    );
    if (matchedCoin) {
      const matchedCoinData = {
        id: pairedCoin,
        known: true,
        isBanned: matchedCoin.isBanned,
        symbol: matchedCoin.symbol,
        isInPanoraTokenList: matchedCoin.isInPanoraTokenList,
      };
      const result = verifiedLevel(matchedCoinData, networkName);
      level = result.level;
      reason = result.reason;
    } else {
      const result = verifiedLevel(
        {
          id: pairedCoin,
          known: data.known,
          symbol: data.symbol,
          isInPanoraTokenList: data.isInPanoraTokenList,
        },
        networkName,
      );
      level = result.level;
      reason = result.reason;
    }
  } else {
    const result = verifiedLevel(data, networkName);
    level = result.level;
    reason = result.reason;
  }
  const {tooltipMessage, icon} = getVerifiedMessageAndIcon(level, reason, t);
  const semanticColors = getSemanticColors(theme.palette.mode);

  const bannerTheme = {
    height: BUTTON_HEIGHT,
    backgroundColor: semanticColors.codeBlock.background,
    "&:hover": {
      backgroundColor: semanticColors.codeBlock.backgroundHover,
    },
    color: theme.palette.primary.main,
    padding: "0.15rem 0.35rem 0.15rem 0.5rem",
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
    borderRadius: 50,
    textDecoration: "none",
  };

  return isLoading ? (
    <Box>{t("common.loadingEllipsis")}</Box>
  ) : (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: "center",
        ...(data.banner ? bannerTheme : {}),
        padding: 1,
      }}
    >
      <StyledTooltip title={tooltipMessage}>{icon}</StyledTooltip>
      {data.banner && <Box>{t(verifiedLevelMessageKey(level))}</Box>}
    </Stack>
  );
}

export function VerifiedCoinCell({data}: {data: VerifiedCellProps}) {
  return (
    <GeneralTableCell
      sx={{
        textAlign: "left",
      }}
    >
      <VerifiedAsset data={data} />
    </GeneralTableCell>
  );
}

export const TEXT_ENCODER = new TextEncoder();

export function getEmojicoinMarketAddressAndTypeTags(args: {symbol: string}) {
  if (!args.symbol.match(/^\p{Emoji}+$/u)) {
    return null;
  }
  const symbolBytes = TEXT_ENCODER.encode(args.symbol);
  const marketAddress = deriveEmojicoinPublisherAddress({
    symbol: symbolBytes,
  });

  return {
    marketAddress,
    coin: `${marketAddress.toString()}::coin_factory::Emojicoin`,
    lp: `${marketAddress.toString()}::coin_factory::EmojicoinLP`,
  };
}

export function deriveEmojicoinPublisherAddress(args: {
  symbol: Uint8Array;
}): AccountAddress {
  return createNamedObjectAddress({
    creator: EMOJICOIN_REGISTRY_ADDRESS,
    seed: args.symbol,
  });
}

export function createNamedObjectAddress(args: {
  creator: AccountAddressInput;
  seed: HexInput;
}): AccountAddress {
  const creatorAddress = AccountAddress.from(args.creator);
  const seed = Hex.fromHexInput(args.seed).toUint8Array();
  const serializedCreatorAddress = creatorAddress.bcsToBytes();
  const preImage = new Uint8Array([
    ...serializedCreatorAddress,
    ...seed,
    DeriveScheme.DeriveObjectAddressFromSeed,
  ]);

  return AccountAddress.from(sha3_256(preImage));
}
