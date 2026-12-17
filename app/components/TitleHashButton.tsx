import {DangerousOutlined} from "@mui/icons-material";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import VerifiedOutlined from "@mui/icons-material/VerifiedOutlined";
import {
  Box,
  Button,
  Link,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import useMediaQuery from "@mui/material/useMediaQuery";
import type React from "react";
import {useEffect, useRef, useState} from "react";
import {useGetNameFromAddress} from "../api/hooks/useGetANS";
import {useScamAddresses} from "../constants";
import {useTranslation} from "../i18n";
import {truncateAddress, truncateAddressMiddle} from "../pages/utils";
import {getSemanticColors} from "../themes/colors/aptosBrandColors";
import {radii} from "../themes/tokens";
import {fontFamilyMono} from "../themes/typography";
import {tryStandardizeAddress} from "../utils";

export const BUTTON_HEIGHT = 34;
export const TOOLTIP_TIME = 2000; // 2s

export enum HashType {
  ACCOUNT = "account",
  TRANSACTION = "transaction",
  NAME = "name",
  STRUCT = "struct",
  SYMBOL = "symbol",
}

interface TitleHashButtonProps {
  hash: string;
  type: HashType;
  isValidator?: boolean;
  nameType?: NameType;
}

export enum NameType {
  ANY = "any",
  ANS = "ans",
  LABEL = "label",
}

export default function TitleHashButton({
  hash,
  type,
  isValidator = false,
  nameType = NameType.ANY,
}: TitleHashButtonProps) {
  if (type !== HashType.NAME) {
    return <HashButton hash={hash} />;
  } else {
    return (
      <Name address={hash} isValidator={isValidator} nameType={nameType} />
    );
  }
}

function HashButton({hash}: {hash: string}) {
  const {t} = useTranslation();
  const theme = useTheme();
  const isOnMobile = !useMediaQuery(theme.breakpoints.up("md"));
  const isOnSmallerScreen = !useMediaQuery(theme.breakpoints.up("lg"));
  const address = tryStandardizeAddress(hash) ?? hash;

  const [tooltipOpen, setTooltipOpen] = useState<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setTooltipOpen(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setTooltipOpen(false);
      }, TOOLTIP_TIME);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  };

  const buttonComponent = (
    <Button
      aria-label={t("common.copyValueAria", {value: address})}
      sx={{
        height: BUTTON_HEIGHT,
        textTransform: "none",
        backgroundColor:
          theme.palette.mode === "dark"
            ? theme.palette.neutralShade.lighter
            : theme.palette.neutralShade.darker,
        display: "flex",
        borderRadius: `${radii.sm}px`,
        border: `1px solid ${theme.palette.divider}`,
        color: "inherit",
        padding: "0.15rem 0.5rem 0.15rem 1rem",
        "&:hover": {
          backgroundColor:
            theme.palette.mode === "dark"
              ? theme.palette.neutralShade.main
              : theme.palette.neutralShade.main,
        },
      }}
      size="small"
      onClick={copyAddress}
      variant="contained"
      endIcon={
        tooltipOpen ? (
          <CheckIcon fontSize="small" color="success" sx={{my: 0.7, mr: 1}} />
        ) : (
          <ContentCopyIcon
            fontSize="small"
            sx={{opacity: "0.75", my: 0.7, mr: 1}}
          />
        )
      }
    >
      <Typography variant="body2" sx={{fontFamily: fontFamilyMono}}>
        {isOnMobile
          ? truncateAddress(address)
          : isOnSmallerScreen
            ? truncateAddressMiddle(address)
            : address}
      </Typography>
    </Button>
  );

  return (
    <Box>
      <Tooltip
        title={t("common.copied")}
        placement="bottom-end"
        open={tooltipOpen}
        disableFocusListener
        disableHoverListener
        disableTouchListener
      >
        {buttonComponent}
      </Tooltip>
    </Box>
  );
}

function Name({
  address,
  isValidator,
  nameType,
}: {
  address: string;
  isValidator: boolean;
  nameType?: NameType;
}) {
  const {t} = useTranslation();
  const theme = useTheme();
  const semanticColors = getSemanticColors(theme.palette.mode);
  const scamAddresses = useScamAddresses();
  const name = useGetNameFromAddress(address, true, isValidator, nameType);

  if (!name) {
    return null;
  }
  const isAns = name.endsWith(".apt") || name.endsWith(".petra");

  const ansStyle = {
    height: BUTTON_HEIGHT,
    backgroundColor:
      theme.palette.mode === "dark"
        ? theme.palette.neutralShade.lighter
        : theme.palette.neutralShade.darker,
    borderRadius: 1,
    color: "inherit",
    padding: "0.15rem 1rem 0.15rem 1rem",
  };

  const knownNameStyle = {
    height: BUTTON_HEIGHT,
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
  };

  let content: React.ReactNode;
  const addr = tryStandardizeAddress(address);
  if (isAns) {
    content = (
      <Link
        href={`https://www.aptosnames.com/name/${name}`}
        target="_blank"
        rel="noopener noreferrer"
        underline="none"
      >
        {name}
      </Link>
    );
  } else if (addr && scamAddresses[addr]) {
    content = (
      <Typography sx={{display: "flex", alignItems: "row", gap: 1}}>
        <span>{name}</span>
        <Tooltip title={t("copyHints.scamAddress")}>
          <DangerousOutlined
            fontSize="small"
            color="error"
            sx={{position: "relative", top: 2}}
          />
        </Tooltip>
      </Typography>
    );
  } else {
    content = (
      <Typography sx={{display: "flex", alignItems: "row", gap: 1}}>
        <span>{name}</span>
        <Tooltip title={t("copyHints.verifiedLabel")}>
          <VerifiedOutlined
            fontSize="small"
            color="info"
            sx={{position: "relative", top: 2}}
          />
        </Tooltip>
      </Typography>
    );
  }

  return (
    <Box>
      <Stack
        sx={[
          {
            justifyContent: "center",
          },
          isAns ? ansStyle : knownNameStyle,
        ]}
      >
        {content}
      </Stack>
    </Box>
  );
}
