import CheckIcon from "@mui/icons-material/Check";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import {
  alpha,
  Box,
  type BoxProps,
  Button,
  IconButton,
  Popover,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import type React from "react";
import {memo, useCallback, useState} from "react";
import {useGetNameFromAddress} from "../api/hooks/useGetANS";
import {
  type CoinDescription,
  useGetCoinList,
} from "../api/hooks/useGetCoinList";
import {useKnownAddressBranding} from "../data/hooks";
import {useTranslation} from "../i18n";
import {
  isValidAccountAddress,
  truncate,
  truncateAddress,
  truncateAddressMiddle,
} from "../pages/utils";
import {Link} from "../routing";
import {getSemanticColors} from "../themes/colors/aptosBrandColors";
import {assertNever, standardizeAddress, toSafeExternalUrl} from "../utils";
import IdenticonImg from "./IdenticonImg";
import IntegerValue from "./IndividualPageContent/ContentValue/IntegerValue";

export enum HashType {
  ACCOUNT = "account",
  TRANSACTION = "transaction",
  OBJECT = "object",
  COIN = "coin",
  FUNGIBLE_ASSET = "fungible_asset",
  OTHERS = "others",
}

function getHashLinkStr(input: string, type: HashType): string {
  switch (type) {
    case HashType.ACCOUNT:
      return `/account/${input}`;
    case HashType.TRANSACTION:
      return `/txn/${input}`;
    case HashType.OBJECT:
      return `/object/${input}`;
    case HashType.COIN:
      return `/coin/${input}`;
    case HashType.FUNGIBLE_ASSET:
      return `/fungible_asset/${input}`;
    case HashType.OTHERS:
      return "";
    default:
      return assertNever(type);
  }
}

function isNumericTransactionVersion(hash: string, type: HashType): boolean {
  return type === HashType.TRANSACTION && /^-?\d+$/.test(hash);
}

function HashLink({hash, type}: {hash: string; type: HashType}) {
  const {formatIntegerString} = useTranslation();
  const display = isNumericTransactionVersion(hash, type)
    ? formatIntegerString(hash)
    : hash;
  switch (type) {
    case HashType.ACCOUNT:
    case HashType.TRANSACTION:
    case HashType.OBJECT:
    case HashType.COIN:
    case HashType.FUNGIBLE_ASSET:
      return (
        <Link to={getHashLinkStr(hash, type)} color="inherit">
          {display}
        </Link>
      );
    case HashType.OTHERS:
      return <>{display}</>;
    default:
      return assertNever(type);
  }
}

interface HashButtonProps extends BoxProps {
  hash: string;
  type: HashType;
  size?: "small" | "large";
  isValidator?: boolean;
  img?: string;
  resolveName?: boolean;
}

interface AccountHashButtonInnerProps extends BoxProps {
  hash: string;
  type: HashType;
  size?: "small" | "large";
  isValidator: boolean;
  resolveName: boolean;
}

const AccountHashButtonInner = memo(function AccountHashButtonInner({
  hash,
  type,
  size = "small",
  isValidator,
  resolveName,
}: AccountHashButtonInnerProps) {
  const {t} = useTranslation();
  // Standardize address
  const address = standardizeAddress(hash);

  const name = useGetNameFromAddress(address, false, isValidator, undefined, {
    enabled: resolveName,
  });
  const knownAddressBranding = useKnownAddressBranding(address);
  const truncateHash =
    size === "large"
      ? truncateAddressMiddle(address)
      : truncateAddress(address);
  const [copyTooltipOpen, setCopyTooltipOpen] = useState(false);
  const theme = useTheme();
  const semanticColors = getSemanticColors(theme.palette.mode);

  const copyAddress = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(address);
        setCopyTooltipOpen(true);
        setTimeout(() => {
          setCopyTooltipOpen(false);
        }, 2000);
      } catch {
        // Clipboard API may be unavailable in non-secure contexts
      }
    },
    [address],
  );

  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: "center",
      }}
    >
      <IdenticonImg
        key={`${address}:${knownAddressBranding?.icon ?? ""}:${knownAddressBranding?.iconBadge ?? ""}`}
        address={address}
        iconSrc={knownAddressBranding?.icon}
        iconBadge={knownAddressBranding?.iconBadge}
      />
      <Box
        sx={{
          display: "inline-flex",
          alignItems: "center",
          backgroundColor: semanticColors.codeBlock.background,
          "&:hover": {
            backgroundColor: semanticColors.codeBlock.backgroundHover,
          },
          color: theme.palette.primary.main,
          padding: "0.15rem 0.25rem 0.15rem 0.85rem",
          borderRadius: 50,
          maxWidth: "100%",
          minWidth: 0,
        }}
      >
        <Link
          to={getHashLinkStr(address, type)}
          sx={{
            color: "inherit",
            overflow: "hidden",
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            textDecoration: "none",
          }}
        >
          <Tooltip
            title={name ?? address}
            enterDelay={500}
            enterNextDelay={500}
          >
            <span>{name ? truncate(name, 9, 11, "...") : truncateHash}</span>
          </Tooltip>
        </Link>
        <Tooltip
          title={copyTooltipOpen ? t("common.copied") : t("common.copyAddress")}
          open={copyTooltipOpen || undefined}
        >
          <IconButton
            aria-label={t("common.copyAddress")}
            sx={{
              color: "inherit",
              "&:hover": {
                backgroundColor: alpha(theme.palette.primary.main, 0.12),
                color: theme.palette.primary.main,
              },
              p: 0.5,
              ml: 0.25,
            }}
            onClick={copyAddress}
            size="small"
          >
            {copyTooltipOpen ? (
              <CheckIcon sx={{fontSize: "0.95rem"}} />
            ) : (
              <ContentCopyIcon sx={{opacity: 0.75, fontSize: "0.95rem"}} />
            )}
          </IconButton>
        </Tooltip>
      </Box>
    </Stack>
  );
});

interface HashButtonInnerProps extends BoxProps {
  label?: string;
  hash: string;
  type: HashType;
  size?: "small" | "large";
  img?: string;
}

const HashButtonInner = memo(function HashButtonInner({
  label,
  hash,
  type,
  size = "small",
  img,
  ...props
}: HashButtonInnerProps) {
  const {t, formatIntegerString} = useTranslation();
  const theme = useTheme();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);

  const hashExpand = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      setAnchorEl(event.currentTarget);
    },
    [],
  );

  const hashCollapse = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      setAnchorEl(null);
    },
    [],
  );

  const open = Boolean(anchorEl);
  const id = open ? "simple-popover" : undefined;

  // Check if img is an emoji (including variation selectors like \uFE0F)
  // The regex matches one or more emoji characters, with optional variation selectors
  const imgIsEmoji = img && /^\p{Emoji}(?:\p{Emoji}|\uFE0F)*$/u.test(img);

  const truncateHash = isNumericTransactionVersion(hash, type)
    ? formatIntegerString(hash)
    : size === "large"
      ? truncateAddressMiddle(hash)
      : truncateAddress(hash);

  let icon = null;
  if (img && imgIsEmoji) {
    icon = (
      <Box component="span" sx={{mr: 1, display: "flex", alignItems: "center"}}>
        {img}
      </Box>
    );
  } else if (img) {
    icon = (
      <Box component="span" sx={{mr: 1, display: "flex", alignItems: "center"}}>
        <img src={img} alt="" height={20} width={20} loading="lazy" />
      </Box>
    );
  }

  return (
    <Box {...props}>
      <Button
        sx={{
          textTransform: "none",
          // Light: paper rows are white; chips use neutral inset gray so the pill reads on the row.
          backgroundColor:
            theme.palette.mode === "dark"
              ? theme.palette.neutralShade.lighter
              : theme.palette.neutralShade.darker,
          display: "flex",
          borderRadius: 1,
          color: "inherit",
          padding: "0.15rem 0.5rem 0.15rem 1rem",
          border:
            theme.palette.mode === "light"
              ? `1px solid ${theme.palette.divider}`
              : undefined,
          "&:hover": {
            backgroundColor:
              theme.palette.mode === "dark"
                ? theme.palette.neutralShade.main
                : theme.palette.action.hover,
          },
          minWidth: 141,
        }}
        aria-describedby={id}
        onClick={hashExpand}
        variant="contained"
        endIcon={<ChevronRightRoundedIcon sx={{opacity: "0.75", m: 0}} />}
      >
        {icon}
        {label ? label : truncateHash}
      </Button>

      <Popover
        onClick={(e) => {
          e.stopPropagation();
        }}
        sx={{
          overflow: "scroll",
          ".MuiPaper-root": {boxShadow: "none"},
          "&.MuiModal-root .MuiBackdrop-root": {
            transition: "none!important",
            backgroundColor: alpha(theme.palette.background.default, 0.5),
          },
        }}
        id={id}
        open={open}
        anchorEl={anchorEl}
        onClose={hashCollapse}
        anchorOrigin={{
          vertical: "center",
          horizontal: "left",
        }}
        transformOrigin={{
          vertical: "center",
          horizontal: "left",
        }}
      >
        <Typography
          sx={{
            display: "flex",
            alignItems: "center",
            backgroundColor:
              theme.palette.mode === "dark"
                ? theme.palette.neutralShade.lighter
                : theme.palette.neutralShade.darker,
            px: 2,
            py: "0.15rem",
            fontSize: "14px",
            overflow: "scroll",
            scrollbarWidth: "none",
            "&::-webkit-scrollbar": {
              display: "none",
            },
          }}
        >
          <HashLink hash={hash} type={type} />
          <IconButton
            aria-label={t("common.collapseHash")}
            onClick={hashCollapse}
            sx={{
              ml: 1,
              mr: 0,
              p: 0,
              "&.MuiButtonBase-root:hover": {
                bgcolor: "transparent",
              },
            }}
          >
            <ChevronLeftRoundedIcon sx={{opacity: "0.5"}} />
          </IconButton>
        </Typography>
      </Popover>
    </Box>
  );
});

interface AssetHashButtonInnerProps extends BoxProps {
  hash: string;
  type: HashType;
  size?: "small" | "large";
  img?: string;
}

const AssetHashButtonInner = memo(function AssetHashButtonInner({
  hash,
  type,
  size = "small",
  img,
}: AssetHashButtonInnerProps) {
  const {t} = useTranslation();
  const {data: coinData} = useGetCoinList();
  const [copyTooltipOpen, setCopyTooltipOpen] = useState(false);
  const theme = useTheme();
  const semanticColors = getSemanticColors(theme.palette.mode);

  const legitCoin: CoinDescription | undefined = coinData?.data?.find(
    (coin: CoinDescription) => {
      const unverified = !coin.panoraTags.some((tag) => tag === "Verified");
      if (unverified) {
        return false;
      }
      if (type === HashType.COIN) {
        return coin.tokenAddress === hash;
      } else {
        return coin.faAddress === hash;
      }
    },
  );

  let coinName = hash;
  if (isValidAccountAddress(hash)) {
    coinName = standardizeAddress(hash);
  }
  const displayName = legitCoin
    ? size === "large"
      ? `${legitCoin.name} (${legitCoin.panoraSymbol ?? legitCoin.symbol})`
      : `${legitCoin.panoraSymbol ?? legitCoin.symbol}`
    : size === "large"
      ? truncateAddressMiddle(coinName)
      : truncateAddress(coinName);

  const copyAddress = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      await navigator.clipboard.writeText(coinName);
      setCopyTooltipOpen(true);
      setTimeout(() => {
        setCopyTooltipOpen(false);
      }, 2000);
    },
    [coinName],
  );

  // Check if img is an emoji (including variation selectors like \uFE0F)
  // The regex matches one or more emoji characters, with optional variation selectors
  const imgIsEmoji = img && /^\p{Emoji}(?:\p{Emoji}|\uFE0F)*$/u.test(img);
  let icon = null;
  if (img && imgIsEmoji) {
    icon = (
      <Box component="span" sx={{mr: 1, display: "flex", alignItems: "center"}}>
        {img}
      </Box>
    );
  } else if (img) {
    // img can come from on-chain metadata (e.g. FA icon_uri): http(s) only
    const safeImgUrl = toSafeExternalUrl(img);
    if (safeImgUrl) {
      icon = (
        <Box
          component="span"
          sx={{mr: 1, display: "flex", alignItems: "center"}}
        >
          <img src={safeImgUrl} height={20} width={20} loading="lazy" alt="" />
        </Box>
      );
    }
  } else if (legitCoin?.logoUrl) {
    const safeLogoUrl = toSafeExternalUrl(legitCoin.logoUrl);
    if (safeLogoUrl) {
      icon = (
        <Box
          component="span"
          sx={{mr: 1, display: "flex", alignItems: "center"}}
        >
          <img src={safeLogoUrl} height={20} width={20} loading="lazy" alt="" />
        </Box>
      );
    }
  }

  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: "center",
      }}
    >
      {icon}
      <Link
        to={getHashLinkStr(coinName, type)}
        sx={{
          backgroundColor: semanticColors.codeBlock.background,
          "&:hover": {
            backgroundColor: semanticColors.codeBlock.backgroundHover,
          },
          color: theme.palette.primary.main,
          padding: "0.15rem 0.35rem 0.15rem 1rem",
          overflow: "hidden",
          whiteSpace: "nowrap",
          textOverflow: "ellipsis",
          borderRadius: 50,
          textDecoration: "none",
        }}
      >
        <Tooltip title={displayName} enterDelay={500} enterNextDelay={500}>
          <span>{displayName}</span>
        </Tooltip>
        <Tooltip title={t("common.copied")} open={copyTooltipOpen}>
          <Button
            sx={{
              color: "inherit",
              "&:hover": {
                backgroundColor: alpha(theme.palette.primary.main, 0.1),
                color: theme.palette.primary.main,
              },
              padding: "0.25rem 0.5rem 0.25rem 0.5rem",
              margin: "0 0 0 0.2rem",
              minWidth: "unset",
              borderRadius: 50,
            }}
            onClick={copyAddress}
            endIcon={
              <ContentCopyIcon sx={{opacity: "0.75", mr: 1}} fontSize="small" />
            }
            size="small"
          />
        </Tooltip>
      </Link>
    </Stack>
  );
});

export default function HashButton({
  hash,
  type,
  size = "small",
  isValidator = false,
  img,
  resolveName = true,
  ...props
}: HashButtonProps) {
  if (type === HashType.ACCOUNT || type === HashType.OBJECT) {
    return (
      <AccountHashButtonInner
        hash={hash}
        type={type}
        size={size}
        isValidator={isValidator}
        resolveName={resolveName}
        {...props}
      />
    );
  } else if (type === HashType.COIN || type === HashType.FUNGIBLE_ASSET) {
    return (
      <AssetHashButtonInner
        hash={hash}
        type={type}
        size={size}
        img={img}
        {...props}
      />
    );
  } else if (isNumericTransactionVersion(hash, type)) {
    return (
      <Box {...props}>
        <IntegerValue value={hash} copyable to={getHashLinkStr(hash, type)} />
      </Box>
    );
  } else {
    return (
      <HashButtonInner
        hash={hash}
        type={type}
        size={size}
        img={img}
        {...props}
      />
    );
  }
}
