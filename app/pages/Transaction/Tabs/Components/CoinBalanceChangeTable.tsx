import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopy from "@mui/icons-material/ContentCopy";
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Stack,
  Table,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type * as React from "react";
import {useCallback, useEffect, useRef, useState} from "react";
import type {Types} from "~/types/aptos";
import {useGetFaMetadata} from "../../../../api/hooks/useGetFaMetadata";
import HashButton, {HashType} from "../../../../components/HashButton";
import IdenticonImg from "../../../../components/IdenticonImg";
import CurrencyValue, {
  getFormattedBalanceStr,
} from "../../../../components/IndividualPageContent/ContentValue/CurrencyValue";
import StyledTooltip from "../../../../components/StyledTooltip";
import GeneralTableBody from "../../../../components/Table/GeneralTableBody";
import GeneralTableCell from "../../../../components/Table/GeneralTableCell";
import GeneralTableHeaderCell from "../../../../components/Table/GeneralTableHeaderCell";
import GeneralTableRow from "../../../../components/Table/GeneralTableRow";
import {
  VerifiedAsset,
  VerifiedCoinCell,
} from "../../../../components/Table/VerifiedCell";
import {useKnownAddressBranding} from "../../../../data/hooks";
import {useTranslation} from "../../../../i18n";
import {getSemanticColors} from "../../../../themes/colors/aptosBrandColors";
import {
  assertNever,
  toSafeExternalUrl,
  tryStandardizeAddress,
} from "../../../../utils";
import {isValidAccountAddress} from "../../../utils";
import {getLearnMoreTooltip} from "../../helpers";
import type {BalanceChange} from "../../utils";

type BalanceChangeCellProps = {
  balanceChange: BalanceChange;
  transaction: Types.UserTransaction;
};

const getDisplayAddress = (address: string): string => {
  const standardized = tryStandardizeAddress(address) ?? address;
  return `${standardized.slice(0, 8)}...${standardized.slice(-6)}`;
};

function AddressCell({balanceChange}: BalanceChangeCellProps) {
  return (
    <GeneralTableCell>
      {balanceChange.address ? (
        <HashButton hash={balanceChange.address} type={HashType.ACCOUNT} />
      ) : null}
    </GeneralTableCell>
  );
}

function TypeCell({balanceChange}: BalanceChangeCellProps) {
  return (
    <GeneralTableCell
      sx={{
        textAlign: "left",
      }}
    >
      {balanceChange.type}
    </GeneralTableCell>
  );
}

function VerifiedCell({balanceChange}: BalanceChangeCellProps) {
  return VerifiedCoinCell({
    data: {
      id: balanceChange.asset.id,
      known: balanceChange.known,
      isBanned: balanceChange.isBanned,
      isInPanoraTokenList: balanceChange.isInPanoraTokenList,
      symbol: balanceChange.asset.symbol,
    },
  });
}

function TokenInfoCell({balanceChange}: BalanceChangeCellProps) {
  const assetId = balanceChange.asset.id;
  const isFa = isValidAccountAddress(assetId);

  const {data: metadata} = useGetFaMetadata(balanceChange.asset.id, {
    enabled: balanceChange.logoUrl === undefined && isFa,
  });

  return (
    <GeneralTableCell sx={{}}>
      <HashButton
        hash={balanceChange.asset.id}
        type={
          balanceChange.asset.id.includes("::")
            ? HashType.COIN
            : HashType.FUNGIBLE_ASSET
        }
        size="large"
        img={balanceChange.logoUrl || metadata?.icon_uri}
      />
    </GeneralTableCell>
  );
}

function AmountCell({balanceChange}: BalanceChangeCellProps) {
  const {t, locale} = useTranslation();
  const theme = useTheme();
  const semanticColors = getSemanticColors(theme.palette.mode);
  const isNegative = balanceChange.amount < 0;
  const amount =
    balanceChange.amount < 0 ? -balanceChange.amount : balanceChange.amount;
  const [showCopied, setShowCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const formattedValue = getFormattedBalanceStr(
    amount.toString(),
    balanceChange.asset.decimals,
    undefined,
    locale,
  );
  const copyText = `${isNegative ? "-" : ""}${formattedValue}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setShowCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setShowCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  };

  return (
    <GeneralTableCell
      sx={{
        textAlign: "right",
        color: isNegative
          ? semanticColors.status.error
          : theme.palette.primary.main,
      }}
    >
      <Stack
        direction="row"
        spacing={0.5}
        sx={{alignItems: "center", justifyContent: "flex-end"}}
      >
        <span>
          {isNegative ? "-" : "+"}
          <CurrencyValue
            amount={amount.toString()}
            currencyCode={balanceChange.asset.symbol}
            decimals={balanceChange.asset.decimals}
          />
        </span>
        <StyledTooltip
          open={showCopied || undefined}
          title={
            showCopied
              ? t("common.copiedExclaim")
              : t("common.copyValueAria", {value: copyText})
          }
          placement="top"
        >
          <IconButton
            size="small"
            aria-label={t("common.copyValueAria", {value: copyText})}
            onClick={handleCopy}
            sx={{p: 0.25, color: "inherit"}}
          >
            {showCopied ? (
              <CheckIcon sx={{fontSize: "0.95rem"}} />
            ) : (
              <ContentCopy sx={{fontSize: "0.95rem", opacity: 0.75}} />
            )}
          </IconButton>
        </StyledTooltip>
      </Stack>
    </GeneralTableCell>
  );
}

const BalanceChangeCells = Object.freeze({
  address: AddressCell,
  type: TypeCell,
  tokenInfo: TokenInfoCell,
  verified: VerifiedCell,
  amount: AmountCell,
});

// Helper function to get absolute amount and sign from a balance change
function getAmountInfo(balanceChange: BalanceChange): {
  isNegative: boolean;
  absoluteAmount: bigint;
} {
  const isNegative = balanceChange.amount < 0;
  const absoluteAmount = isNegative
    ? -balanceChange.amount
    : balanceChange.amount;
  return {isNegative, absoluteAmount};
}

// Helper function to generate a unique key for a balance change
function getBalanceChangeKey(
  balanceChange: BalanceChange,
  index: number,
): string {
  return `${balanceChange.address}-${balanceChange.asset.id}-${balanceChange.type}-${index}`;
}

// Modal component for displaying full balance change details
type BalanceChangeDetailsModalProps = {
  open: boolean;
  onClose: () => void;
  balanceChange: BalanceChange | null;
};

function BalanceChangeDetailsModal({
  open,
  onClose,
  balanceChange,
}: BalanceChangeDetailsModalProps) {
  const theme = useTheme();
  const {t} = useTranslation();
  const semanticColors = getSemanticColors(theme.palette.mode);

  if (!balanceChange) return null;

  const {isNegative, absoluteAmount} = getAmountInfo(balanceChange);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      slotProps={{
        paper: {
          sx: {
            borderRadius: 2,
            backgroundColor: theme.palette.background.paper,
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          pb: 1,
        }}
      >
        <Typography
          variant="h6"
          sx={{
            fontWeight: 600,
          }}
        >
          {t("tabs.transaction.balanceChange")}
        </Typography>
        <IconButton
          aria-label={t("common.close")}
          onClick={onClose}
          size="small"
          sx={{color: theme.palette.text.secondary}}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <Divider />
      <DialogContent sx={{pt: 2}}>
        <Stack spacing={2.5}>
          {/* Account */}
          <Box>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                mb: 0.5,
                display: "block",
              }}
            >
              {t("table.account")}
            </Typography>
            {balanceChange.address && (
              <HashButton
                hash={balanceChange.address}
                type={HashType.ACCOUNT}
                size="large"
              />
            )}
          </Box>

          {/* Event Type */}
          <Box>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                mb: 0.5,
                display: "block",
              }}
            >
              {t("table.eventType")}
            </Typography>
            <Typography variant="body2">{balanceChange.type}</Typography>
          </Box>

          {/* Asset */}
          <Box>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                mb: 0.5,
                display: "block",
              }}
            >
              {t("table.asset")}
            </Typography>
            <HashButton
              hash={balanceChange.asset.id}
              type={
                balanceChange.asset.id.includes("::")
                  ? HashType.COIN
                  : HashType.FUNGIBLE_ASSET
              }
              size="large"
              img={balanceChange.logoUrl}
            />
          </Box>

          {/* Verification Status */}
          <Box>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                mb: 0.5,
                display: "block",
              }}
            >
              {t("table.verified")}
            </Typography>
            <VerifiedAsset
              data={{
                id: balanceChange.asset.id,
                known: balanceChange.known,
                isBanned: balanceChange.isBanned,
                isInPanoraTokenList: balanceChange.isInPanoraTokenList,
                symbol: balanceChange.asset.symbol,
                banner: true,
              }}
            />
          </Box>

          {/* Amount */}
          <Box>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                mb: 0.5,
                display: "block",
              }}
            >
              {t("table.amount")}
            </Typography>
            <Typography
              variant="body1"
              sx={{
                fontWeight: 600,
                color: isNegative
                  ? semanticColors.status.error
                  : theme.palette.primary.main,
              }}
            >
              {isNegative ? "-" : "+"}
              <CurrencyValue
                amount={absoluteAmount.toString()}
                currencyCode={balanceChange.asset.symbol}
                decimals={balanceChange.asset.decimals}
              />
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

// Mobile card component for balance changes
type BalanceChangeCardProps = {
  balanceChange: BalanceChange;
  onClick: () => void;
};

function BalanceChangeCard({balanceChange, onClick}: BalanceChangeCardProps) {
  const theme = useTheme();
  const semanticColors = getSemanticColors(theme.palette.mode);

  const {isNegative, absoluteAmount} = getAmountInfo(balanceChange);

  const assetId = balanceChange.asset.id;
  const isFa = isValidAccountAddress(assetId);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onClick();
      }
    },
    [onClick],
  );

  const {data: metadata} = useGetFaMetadata(balanceChange.asset.id, {
    enabled: balanceChange.logoUrl === undefined && isFa,
  });

  // logoUrl falls back to on-chain FA icon_uri (attacker-controlled): http(s) only
  const logoUrl = toSafeExternalUrl(
    balanceChange.logoUrl || metadata?.icon_uri || "",
  );

  const accountBranding = useKnownAddressBranding(balanceChange.address);

  return (
    <Paper
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      sx={{
        px: 2,
        py: 1.5,
        mb: 1,
        cursor: "pointer",
        backgroundColor: theme.palette.background.paper,
        borderRadius: 2,
        "&:hover": {
          filter:
            theme.palette.mode === "dark"
              ? "brightness(0.9)"
              : "brightness(0.99)",
        },
        "&:active": {
          background: theme.palette.neutralShade.main,
          transform: "translate(0,0.1rem)",
        },
        "&:focus-visible": {
          outline: `2px solid ${theme.palette.primary.main}`,
          outlineOffset: 2,
        },
      }}
    >
      {/* Row 1: Type badge and Amount */}
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          mb: 0.75,
        }}
      >
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              px: 1,
              py: 0.25,
              borderRadius: 1,
              backgroundColor:
                theme.palette.mode === "dark"
                  ? theme.palette.neutralShade.lighter
                  : theme.palette.neutralShade.darker,
              fontWeight: 500,
            }}
          >
            {balanceChange.type}
          </Typography>
        </Stack>
        <Typography
          variant="body2"
          sx={{
            fontWeight: 600,
            color: isNegative
              ? semanticColors.status.error
              : theme.palette.primary.main,
          }}
        >
          {isNegative ? "-" : "+"}
          <CurrencyValue
            amount={absoluteAmount.toString()}
            currencyCode={balanceChange.asset.symbol}
            decimals={balanceChange.asset.decimals}
          />
        </Typography>
      </Stack>
      {/* Row 2: Account address and Asset with icon */}
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          mt: 0.5,
        }}
      >
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            mr: 2,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              display: "block",
              mb: 0.5,
            }}
          >
            Account
          </Typography>
          <Stack
            direction="row"
            spacing={0.75}
            sx={{
              alignItems: "center",
            }}
          >
            {balanceChange.address && (
              <Box
                sx={{
                  flexShrink: 0,
                  width: 20,
                  height: 20,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  "& img": {
                    width: 20,
                    height: 20,
                    display: "block",
                  },
                }}
              >
                <IdenticonImg
                  key={`${balanceChange.address}:${accountBranding?.icon ?? ""}:${accountBranding?.iconBadge ?? ""}`}
                  address={balanceChange.address}
                  iconSrc={accountBranding?.icon}
                  iconBadge={accountBranding?.iconBadge}
                  sizePx={20}
                />
              </Box>
            )}
            <Typography
              variant="body2"
              sx={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                color: theme.palette.primary.main,
                minWidth: 0,
              }}
            >
              {balanceChange.address
                ? getDisplayAddress(balanceChange.address)
                : "-"}
            </Typography>
          </Stack>
        </Box>
        <Stack
          direction="row"
          spacing={0.5}
          sx={{
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt=""
              style={{width: 16, height: 16, borderRadius: 4}}
            />
          )}
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
            }}
          >
            {balanceChange.asset.symbol || "Unknown"}
          </Typography>
          <VerifiedAsset
            data={{
              id: balanceChange.asset.id,
              known: balanceChange.known,
              isBanned: balanceChange.isBanned,
              isInPanoraTokenList: balanceChange.isInPanoraTokenList,
              symbol: balanceChange.asset.symbol,
            }}
          />
        </Stack>
      </Stack>
    </Paper>
  );
}

type Column = keyof typeof BalanceChangeCells;

const DEFAULT_COLUMNS: Column[] = [
  "address",
  "type",
  "tokenInfo",
  "verified",
  "amount",
];

type BalanceChangeRowProps = {
  balanceChange: BalanceChange;
  transaction: Types.UserTransaction;
  columns: Column[];
};

function BalanceChangeRow({
  balanceChange,
  transaction,
  columns,
}: BalanceChangeRowProps) {
  return (
    <GeneralTableRow>
      {columns.map((column) => {
        const Cell = BalanceChangeCells[column];
        return (
          <Cell
            key={column}
            balanceChange={balanceChange}
            transaction={transaction}
          />
        );
      })}
    </GeneralTableRow>
  );
}

type BalanceChangeHeaderCellProps = {
  column: Column;
};

function BalanceChangeHeaderCell({column}: BalanceChangeHeaderCellProps) {
  switch (column) {
    case "address":
      return <GeneralTableHeaderCell headerKey="table.account" />;
    case "type":
      return <GeneralTableHeaderCell headerKey="table.eventType" />;
    case "tokenInfo":
      return <GeneralTableHeaderCell headerKey="table.asset" />;
    case "verified":
      return (
        <GeneralTableHeaderCell
          headerKey="table.verified"
          tooltip={getLearnMoreTooltip("coin_verification")}
          isTableTooltip={true}
        />
      );
    case "amount":
      return (
        <GeneralTableHeaderCell
          headerKey="table.change"
          textAlignRight={true}
        />
      );
    default:
      return assertNever(column);
  }
}

type CoinBalanceChangeTableProps = {
  balanceChanges: BalanceChange[];
  transaction: Types.UserTransaction;
  columns?: Column[];
};

export function CoinBalanceChangeTable({
  balanceChanges,
  transaction,
  columns = DEFAULT_COLUMNS,
}: CoinBalanceChangeTableProps) {
  const {t} = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [selectedBalanceChange, setSelectedBalanceChange] =
    useState<BalanceChange | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const handleCardClick = useCallback((balanceChange: BalanceChange) => {
    setSelectedBalanceChange(balanceChange);
    setModalOpen(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalOpen(false);
    // Delay clearing the selected balance change until after the modal
    // close animation has had time to complete.
    setTimeout(() => {
      setSelectedBalanceChange(null);
    }, 200);
  }, []);

  // Mobile card view
  if (isMobile) {
    return (
      <>
        <Box sx={{maxHeight: "800px", overflow: "auto"}}>
          {balanceChanges.map((balanceChange, i) => (
            <BalanceChangeCard
              key={getBalanceChangeKey(balanceChange, i)}
              balanceChange={balanceChange}
              onClick={() => handleCardClick(balanceChange)}
            />
          ))}
        </Box>
        <BalanceChangeDetailsModal
          open={modalOpen}
          onClose={handleCloseModal}
          balanceChange={selectedBalanceChange}
        />
      </>
    );
  }

  // Desktop table view
  return (
    <Table
      aria-label={t("common.balanceChangesAria")}
      data-entity-type="balance-change"
    >
      <TableHead>
        <TableRow>
          {columns.map((column) => (
            <BalanceChangeHeaderCell key={column} column={column} />
          ))}
        </TableRow>
      </TableHead>
      <GeneralTableBody>
        {balanceChanges.map((balanceChange, i) => {
          return (
            <BalanceChangeRow
              key={getBalanceChangeKey(balanceChange, i)}
              balanceChange={balanceChange}
              transaction={transaction}
              columns={columns}
            />
          );
        })}
      </GeneralTableBody>
    </Table>
  );
}
