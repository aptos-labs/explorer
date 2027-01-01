import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopy from "@mui/icons-material/ContentCopy";
import OpenInNew from "@mui/icons-material/OpenInNew";
import RefreshIcon from "@mui/icons-material/Refresh";
import TextSnippetOutlined from "@mui/icons-material/TextSnippetOutlined";
import {Box, Link, Paper, Stack, useMediaQuery, useTheme} from "@mui/material";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Table from "@mui/material/Table";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {useQuery} from "@tanstack/react-query";
import * as React from "react";
import {useMemo} from "react";
import type {Types} from "~/types/aptos";
import {getLedgerInfo} from "../../api";
import {hasFreshPrunedWatermark} from "../../api/archivalNode";
import {useGetTransaction} from "../../api/hooks/useGetTransaction";
import {
  type IndexerTransferActivity,
  type SummaryCounterparty,
  useGetUserTransactionSummaries,
} from "../../api/hooks/useGetUserTransactionSummaries";
import {useGetIsGraphqlClientSupported} from "../../api/hooks/useGraphqlClient";
import HashButton, {HashType} from "../../components/HashButton";
import GasFeeValue from "../../components/IndividualPageContent/ContentValue/GasFeeValue";
import IntegerValue from "../../components/IndividualPageContent/ContentValue/IntegerValue";
import {
  TransactionCardSkeleton,
  TransactionRowSkeleton,
} from "../../components/PageLoadSkeletons";
import {PostQuantumTransactionBadge} from "../../components/PostQuantumBadge";
import StyledTooltip from "../../components/StyledTooltip";
import GeneralTableBody from "../../components/Table/GeneralTableBody";
import GeneralTableCell from "../../components/Table/GeneralTableCell";
import GeneralTableHeaderCell from "../../components/Table/GeneralTableHeaderCell";
import GeneralTableRow from "../../components/Table/GeneralTableRow";
import VirtualizedTableBody from "../../components/Table/VirtualizedTableBody";
import {TableTransactionStatus} from "../../components/TransactionStatus";
import {
  TableTransactionType,
  TransactionTypeName,
} from "../../components/TransactionType";
import {DataTableShell} from "../../components/ui";
import {useAptosClient, useNetworkValue} from "../../global-config";
import {useTranslation} from "../../i18n";
import {
  Link as RouterLink,
  useAugmentToWithGlobalSearchParams,
  useNavigate,
} from "../../routing";
import {fontFamilyMono} from "../../themes/typography";
import {assertNever, standardizeAddress} from "../../utils";
import TransactionFunction from "../Transaction/Tabs/Components/TransactionFunction";
import {getTransactionCounterparty} from "../Transaction/utils";
import {getTableFormattedTimestamp, truncateAddress} from "../utils";
import TokenTransferDisplay, {
  TokenTransferModalProvider,
} from "./Components/TokenTransferDisplay";
import TransactionTypeTooltip from "./Components/TransactionTypeTooltip";
import {isSystemTransaction} from "./isSystemTransaction";

type TransactionCellProps = {
  transaction: Types.Transaction;
  address?: string;
  counterpartyOverride?: SummaryCounterparty;
  indexerActivities?: IndexerTransferActivity[];
};

/** Muted placeholder for cells that are structurally empty on system transactions. */
function SystemCellPlaceholder() {
  const {t} = useTranslation();
  return (
    <StyledTooltip
      arrow
      title={
        <>
          <Typography variant="body2" sx={{whiteSpace: "normal"}}>
            {t("tooltips.systemTransaction")}
          </Typography>
          <Link
            href="https://aptos.dev/network/blockchain/txns-states"
            target="_blank"
            rel="noopener noreferrer"
            underline="none"
            sx={{display: "inline-block", mt: 0.5, fontWeight: 600}}
          >
            {t("common.learnMore")}
          </Link>
        </>
      }
    >
      <Typography variant="body2" sx={{color: "text.disabled", cursor: "help"}}>
        {t("table.systemPlaceholder")}
      </Typography>
    </StyledTooltip>
  );
}

function SequenceNumberCell({transaction}: TransactionCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "left"}}>
      {"sequence_number" in transaction && (
        <IntegerValue value={transaction.sequence_number} />
      )}
    </GeneralTableCell>
  );
}

function TransactionVersionStatusCell({transaction}: TransactionCellProps) {
  return (
    <GeneralTableCell sx={{textAlign: "left"}}>
      <Stack direction="row" spacing={0.5} sx={{alignItems: "center"}}>
        {"version" in transaction && (
          <IntegerValue
            value={transaction.version}
            copyable
            to={`/txn/${transaction.version}`}
          />
        )}
        {"success" in transaction && (
          <TableTransactionStatus success={transaction.success} />
        )}
        <PostQuantumTransactionBadge
          transaction={transaction}
          variant="compact"
        />
      </Stack>
    </GeneralTableCell>
  );
}

function TransactionTypeCell({transaction}: TransactionCellProps) {
  return (
    <GeneralTableCell>
      {<TableTransactionType type={transaction.type} />}
    </GeneralTableCell>
  );
}

function TransactionTimestampCell({transaction}: TransactionCellProps) {
  const {locale, timestampTimeZone} = useTranslation();
  const timestamp =
    "timestamp" in transaction ? (
      getTableFormattedTimestamp(
        transaction.timestamp,
        locale,
        timestampTimeZone,
      )
    ) : (
      // Genesis transaction
      <Typography variant="subtitle2" align="center">
        -
      </Typography>
    );

  return <GeneralTableCell>{timestamp}</GeneralTableCell>;
}

function TransactionSenderCell({transaction}: TransactionCellProps) {
  let sender: string | undefined;
  if (transaction.type === TransactionTypeName.User) {
    sender = (transaction as Types.UserTransaction).sender;
  } else if (transaction.type === "block_metadata_transaction") {
    sender = (transaction as Types.BlockMetadataTransaction).proposer;
  }

  return (
    <GeneralTableCell>
      {sender ? (
        <HashButton hash={sender} type={HashType.ACCOUNT} />
      ) : (
        isSystemTransaction(transaction) && <SystemCellPlaceholder />
      )}
    </GeneralTableCell>
  );
}

function TransactionReceiverOrCounterPartyCell({
  transaction,
  counterpartyOverride,
}: TransactionCellProps) {
  const {t} = useTranslation();
  const counterparty =
    counterpartyOverride ?? getTransactionCounterparty(transaction);
  // TODO: Look into adding a different column for smart contract, so it doesn't get confused with the receiver.
  return (
    <GeneralTableCell>
      {counterparty ? (
        <Box
          sx={{display: "flex", fontSize: "inherit", alignItems: "row", gap: 1}}
        >
          {counterparty.role === "smartContract" ? (
            <Tooltip title={t("table.smartContract")} placement="top">
              <TextSnippetOutlined sx={{position: "relative", top: 2}} />
            </Tooltip>
          ) : (
            <Tooltip title={t("table.receiver")} placement="top">
              <ArrowForwardOutlined sx={{position: "relative", top: 2}} />
            </Tooltip>
          )}
          <span>
            <HashButton hash={counterparty.address} type={HashType.ACCOUNT} />
          </span>
        </Box>
      ) : (
        isSystemTransaction(transaction) && <SystemCellPlaceholder />
      )}
    </GeneralTableCell>
  );
}

function TransactionFunctionCell({transaction}: TransactionCellProps) {
  return (
    <GeneralTableCell
      sx={{
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
      }}
    >
      {"payload" in transaction ? (
        <TransactionFunction
          transaction={transaction}
          sx={{maxWidth: {xs: 180, md: 220, lg: 260, xl: 340}}}
        />
      ) : (
        isSystemTransaction(transaction) && <SystemCellPlaceholder />
      )}
    </GeneralTableCell>
  );
}

function TransactionTokenTransfer({
  transaction,
  address,
  indexerActivities,
}: {
  transaction: Types.Transaction;
  address?: string;
  indexerActivities?: IndexerTransferActivity[];
}) {
  return (
    <TokenTransferDisplay
      transaction={transaction}
      address={address}
      indexerActivities={indexerActivities}
      emptyFallback={
        isSystemTransaction(transaction) ? <SystemCellPlaceholder /> : undefined
      }
    />
  );
}

function TransactionAmountGasCell({
  transaction,
  address,
  indexerActivities,
}: TransactionCellProps) {
  const theme = useTheme();
  const {t} = useTranslation();

  return (
    <GeneralTableCell sx={{paddingY: 1}}>
      <Stack sx={{textAlign: "right"}}>
        <TransactionTokenTransfer
          transaction={transaction}
          address={address}
          indexerActivities={indexerActivities}
        />
        <Box sx={{fontSize: 11, color: theme.palette.text.secondary}}>
          {"gas_used" in transaction && "gas_unit_price" in transaction ? (
            <span>
              {t("common.gas")}{" "}
              <GasFeeValue
                gasUsed={transaction.gas_used}
                gasUnitPrice={transaction.gas_unit_price}
                transactionData={transaction}
                netGasCost
              />
            </span>
          ) : null}
        </Box>
      </Stack>
    </GeneralTableCell>
  );
}

const TransactionCells = Object.freeze({
  sequenceNum: SequenceNumberCell,
  versionStatus: TransactionVersionStatusCell,
  type: TransactionTypeCell,
  timestamp: TransactionTimestampCell,
  sender: TransactionSenderCell,
  receiverOrCounterParty: TransactionReceiverOrCounterPartyCell,
  function: TransactionFunctionCell,
  amountGas: TransactionAmountGasCell,
});

// Transaction Detail Dialog for mobile view
type TransactionDetailDialogProps = {
  open: boolean;
  onClose: () => void;
  transaction: Types.Transaction;
  address?: string;
  counterpartyOverride?: SummaryCounterparty;
  indexerActivities?: IndexerTransferActivity[];
};

function TransactionDetailDialog({
  open,
  onClose,
  transaction,
  address,
  counterpartyOverride,
  indexerActivities,
}: TransactionDetailDialogProps) {
  const {t, locale, timestampTimeZone} = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const augmentTo = useAugmentToWithGlobalSearchParams();
  const [copiedField, setCopiedField] = React.useState<string | null>(null);

  const version = "version" in transaction ? transaction.version : null;
  const timestamp =
    "timestamp" in transaction
      ? getTableFormattedTimestamp(
          transaction.timestamp,
          locale,
          timestampTimeZone,
        )
      : "-";
  const counterparty =
    counterpartyOverride ?? getTransactionCounterparty(transaction);
  const sender =
    transaction.type === TransactionTypeName.User
      ? standardizeAddress((transaction as Types.UserTransaction).sender)
      : null;

  const handleCopy = async (text: string, field: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleViewFullDetails = () => {
    onClose();
    if (version) {
      navigate({to: augmentTo(`/txn/${version}`)});
    }
  };

  // Check if transaction has a payload (for showing Function section)
  const hasPayload = "payload" in transaction;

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
            m: 2,
            maxHeight: "calc(100vh - 32px)",
          },
        },
      }}
    >
      <DialogTitle sx={{pr: 6, pb: 1}}>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <Typography variant="h6" component="span">
            {t("txn.entity")}
          </Typography>
          <Box sx={{fontWeight: 600, color: "primary.main"}}>
            <IntegerValue
              value={version}
              copyable
              to={version != null ? `/txn/${version}` : undefined}
            />
          </Box>
          {"success" in transaction && (
            <TableTransactionStatus success={transaction.success} />
          )}
          <PostQuantumTransactionBadge
            transaction={transaction}
            variant="title"
            showScheme={false}
          />
        </Stack>
        <IconButton
          aria-label={t("common.closeDialogAria")}
          onClick={onClose}
          sx={{
            position: "absolute",
            right: 8,
            top: 8,
            color: theme.palette.text.secondary,
          }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {/* Type and Timestamp */}
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "center",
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
                variant="body2"
                sx={{
                  color: "text.secondary",
                }}
              >
                {t("fields.type")}
              </Typography>
              <TableTransactionType type={transaction.type} />
            </Stack>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
              }}
            >
              {timestamp}
            </Typography>
          </Stack>

          {/* Function */}
          {hasPayload && (
            <Box>
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  mb: 0.5,
                }}
              >
                {t("table.function")}
              </Typography>
              <Box
                sx={{
                  p: 1.5,
                  backgroundColor:
                    theme.palette.mode === "dark"
                      ? theme.palette.background.default
                      : theme.palette.neutralShade.darker,
                  borderRadius: 1,
                  wordBreak: "break-word",
                }}
              >
                <TransactionFunction transaction={transaction} />
              </Box>
            </Box>
          )}

          {/* Sender */}
          {sender && (
            <Box>
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  mb: 0.5,
                }}
              >
                {t("table.sender")}
              </Typography>
              <Stack
                direction="row"
                spacing={1}
                sx={{
                  alignItems: "center",
                }}
              >
                <HashButton hash={sender} type={HashType.ACCOUNT} />
                <Tooltip
                  title={
                    copiedField === "sender"
                      ? t("common.copiedExclaim")
                      : t("common.copyAddressHint")
                  }
                >
                  <IconButton
                    aria-label={t("common.copySenderAria")}
                    size="small"
                    onClick={() => handleCopy(sender, "sender")}
                  >
                    <ContentCopy fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Box>
          )}

          {/* Counterparty (Receiver/Contract) */}
          {counterparty && (
            <Box>
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  mb: 0.5,
                }}
              >
                {counterparty.role === "smartContract"
                  ? t("table.contract")
                  : t("table.receiver")}
              </Typography>
              <Stack
                direction="row"
                spacing={1}
                sx={{
                  alignItems: "center",
                }}
              >
                {counterparty.role === "smartContract" ? (
                  <TextSnippetOutlined
                    sx={{fontSize: 18, color: theme.palette.text.secondary}}
                  />
                ) : (
                  <ArrowForwardOutlined
                    sx={{fontSize: 18, color: theme.palette.text.secondary}}
                  />
                )}
                <HashButton
                  hash={counterparty.address}
                  type={HashType.ACCOUNT}
                />
                <Tooltip
                  title={
                    copiedField === "counterparty"
                      ? t("common.copiedExclaim")
                      : t("common.copyAddressHint")
                  }
                >
                  <IconButton
                    aria-label={t("common.copyCounterpartyAria")}
                    size="small"
                    onClick={() =>
                      handleCopy(counterparty.address, "counterparty")
                    }
                  >
                    <ContentCopy fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Box>
          )}

          {/* Amount */}
          <Box>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                mb: 0.5,
              }}
            >
              {t("table.amount")}
            </Typography>
            <Box sx={{fontWeight: 500}}>
              <TransactionTokenTransfer
                transaction={transaction}
                address={address}
                indexerActivities={indexerActivities}
              />
            </Box>
          </Box>

          {/* Gas Fee */}
          {"gas_used" in transaction && "gas_unit_price" in transaction && (
            <Box>
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  mb: 0.5,
                }}
              >
                Gas Fee
              </Typography>
              <Typography variant="body1">
                <GasFeeValue
                  gasUsed={transaction.gas_used}
                  gasUnitPrice={transaction.gas_unit_price}
                  transactionData={transaction}
                  netGasCost
                />
              </Typography>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{p: 2}}>
        <Button
          variant="contained"
          fullWidth
          onClick={handleViewFullDetails}
          endIcon={<OpenInNew />}
          sx={{borderRadius: 2}}
        >
          {t("table.viewFullDetails")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Mobile card component for transactions
type TransactionCardProps = {
  transaction: Types.Transaction;
  address?: string;
  counterpartyOverride?: SummaryCounterparty;
  indexerActivities?: IndexerTransferActivity[];
};

function TransactionCard({
  transaction,
  address,
  counterpartyOverride,
  indexerActivities,
}: TransactionCardProps) {
  const {t, locale, timestampTimeZone} = useTranslation();
  const theme = useTheme();
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const version = "version" in transaction ? transaction.version : null;
  const timestamp =
    "timestamp" in transaction
      ? getTableFormattedTimestamp(
          transaction.timestamp,
          locale,
          timestampTimeZone,
        )
      : "-";
  const counterparty =
    counterpartyOverride ?? getTransactionCounterparty(transaction);

  const handleClick = () => {
    setDialogOpen(true);
  };

  const handleDialogClose = () => {
    setDialogOpen(false);
  };

  return (
    <>
      <Paper
        onClick={handleClick}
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
        }}
      >
        {/* Row 1: Version, Type Icon, Status, Timestamp */}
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
              sx={{fontWeight: 600, fontSize: "0.9rem", color: "primary.main"}}
            >
              <IntegerValue value={version} copyable />
            </Typography>
            <TableTransactionType type={transaction.type} />
            {"success" in transaction && !transaction.success && (
              <TableTransactionStatus success={false} />
            )}
            <PostQuantumTransactionBadge
              transaction={transaction}
              variant="compact"
            />
          </Stack>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
            }}
          >
            {timestamp}
          </Typography>
        </Stack>

        {/* Row 2: Function (full, wraps naturally) */}
        <Box sx={{mb: 0.5}}>
          <TransactionFunction
            transaction={transaction}
            sx={{
              fontSize: "0.85rem",
            }}
          />
        </Box>

        {/* Row 3: Counterparty + Amount/Gas */}
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Box sx={{minWidth: 0, overflow: "hidden"}}>
            {counterparty && (
              <Stack
                direction="row"
                spacing={0.5}
                sx={{
                  alignItems: "center",
                }}
              >
                {counterparty.role === "smartContract" ? (
                  <Tooltip title={t("table.smartContract")} placement="top">
                    <TextSnippetOutlined
                      sx={{fontSize: 14, color: theme.palette.text.secondary}}
                    />
                  </Tooltip>
                ) : (
                  <Tooltip title={t("table.receiver")} placement="top">
                    <ArrowForwardOutlined
                      sx={{fontSize: 14, color: theme.palette.text.secondary}}
                    />
                  </Tooltip>
                )}
                <Typography
                  variant="caption"
                  sx={{
                    color: theme.palette.text.secondary,
                    fontFamily: fontFamilyMono,
                  }}
                >
                  {truncateAddress(counterparty.address)}
                </Typography>
              </Stack>
            )}
          </Box>
          <Stack
            direction="row"
            spacing={1}
            sx={{
              alignItems: "center",
              flexShrink: 0,
            }}
          >
            <TransactionTokenTransfer
              transaction={transaction}
              address={address}
              indexerActivities={indexerActivities}
            />
            {"gas_used" in transaction && "gas_unit_price" in transaction && (
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.text.secondary,
                  fontSize: "0.75rem",
                }}
              >
                <GasFeeValue
                  gasUsed={transaction.gas_used}
                  gasUnitPrice={transaction.gas_unit_price}
                  transactionData={transaction}
                  netGasCost
                />
              </Typography>
            )}
          </Stack>
        </Stack>
      </Paper>
      <TransactionDetailDialog
        open={dialogOpen}
        onClose={handleDialogClose}
        transaction={transaction}
        address={address}
        counterpartyOverride={counterpartyOverride}
        indexerActivities={indexerActivities}
      />
    </>
  );
}

type TransactionColumn = keyof typeof TransactionCells;

const DEFAULT_COLUMNS: TransactionColumn[] = [
  "versionStatus",
  "type",
  "timestamp",
  "sender",
  "receiverOrCounterParty",
  "function",
  "amountGas",
];

type TransactionRowProps = {
  transaction: Types.Transaction;
  columns: TransactionColumn[];
  address?: string;
  counterpartyOverride?: SummaryCounterparty;
  indexerActivities?: IndexerTransferActivity[];
};

const TransactionRow = React.memo(function TransactionRow({
  transaction,
  columns,
  address,
  counterpartyOverride,
  indexerActivities,
}: TransactionRowProps) {
  return (
    <GeneralTableRow
      to={`/txn/${"version" in transaction && transaction.version}`}
    >
      {columns.map((column) => {
        const Cell = TransactionCells[column];
        return (
          <Cell
            key={column}
            transaction={transaction}
            address={address}
            counterpartyOverride={counterpartyOverride}
            indexerActivities={indexerActivities}
          />
        );
      })}
    </GeneralTableRow>
  );
});

type UserTransactionRowProps = {
  version: number;
  columns: TransactionColumn[];
  address?: string;
};

const UserTransactionRow = React.memo(function UserTransactionRow({
  version,
  columns,
  address,
}: UserTransactionRowProps) {
  const {t} = useTranslation();
  const {
    data: transaction,
    isError,
    isPending,
    refetch,
  } = useGetTransaction(version.toString());

  if (isError) {
    return (
      <GeneralTableRow>
        <GeneralTableCell colSpan={columns.length}>
          <Stack
            direction="row"
            spacing={2}
            sx={{alignItems: "center", justifyContent: "space-between"}}
          >
            <Stack direction="row" spacing={1.5} sx={{alignItems: "center"}}>
              <RouterLink
                to={`/txn/${version}`}
                underline="hover"
                sx={{fontWeight: 600}}
              >
                {version}
              </RouterLink>
              <Typography variant="body2" color="text.secondary">
                {t("notFound.transactionLoad")}
              </Typography>
            </Stack>
            <Button
              size="small"
              variant="text"
              startIcon={<RefreshIcon fontSize="small" />}
              onClick={() => {
                void refetch();
              }}
            >
              {t("common.tryAgain")}
            </Button>
          </Stack>
        </GeneralTableCell>
      </GeneralTableRow>
    );
  }

  if (isPending || !transaction) {
    return <TransactionRowSkeleton columnCount={columns.length} />;
  }

  return (
    <GeneralTableRow to={`/txn/${version}`}>
      {columns.map((column) => {
        const Cell = TransactionCells[column];
        return (
          <Cell key={column} transaction={transaction} address={address} />
        );
      })}
    </GeneralTableRow>
  );
});

type TransactionHeaderCellProps = {
  column: TransactionColumn;
};

function TransactionHeaderCell({column}: TransactionHeaderCellProps) {
  switch (column) {
    case "sequenceNum":
      return <GeneralTableHeaderCell headerKey="table.hash" />;
    case "versionStatus":
      return <GeneralTableHeaderCell headerKey="table.version" />;
    case "type":
      return (
        <GeneralTableHeaderCell
          headerKey="table.type"
          tooltip={<TransactionTypeTooltip />}
          sx={{textAlign: "center"}}
        />
      );
    case "timestamp":
      return <GeneralTableHeaderCell headerKey="table.timestamp" />;
    case "sender":
      return <GeneralTableHeaderCell headerKey="table.sender" />;
    case "receiverOrCounterParty":
      return <GeneralTableHeaderCell headerKey="table.sentTo" />;
    case "function":
      return <GeneralTableHeaderCell headerKey="table.function" />;
    case "amountGas":
      return <GeneralTableHeaderCell headerKey="table.amount" textAlignRight />;
    default:
      return assertNever(column);
  }
}

type TransactionsTableProps = {
  transactions: Types.Transaction[];
  columns?: TransactionColumn[];
  address?: string;
};

export default function TransactionsTable({
  transactions,
  columns = DEFAULT_COLUMNS,
  address,
}: TransactionsTableProps) {
  const {t} = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const rows = useMemo(
    () =>
      transactions.map((transaction) => (
        <TransactionRow
          key={transaction.hash}
          transaction={transaction}
          columns={columns}
        />
      )),
    [transactions, columns],
  );

  // Mobile card view
  if (isMobile) {
    return (
      <TokenTransferModalProvider>
        <Box>
          {transactions.map((transaction) => (
            <TransactionCard
              key={transaction.hash}
              transaction={transaction}
              address={address}
            />
          ))}
        </Box>
      </TokenTransferModalProvider>
    );
  }

  // Desktop table view
  return (
    <TokenTransferModalProvider>
      <DataTableShell>
        <Table
          aria-label={t("common.transactions")}
          data-entity-type="transaction"
        >
          <TableHead>
            <TableRow>
              {columns.map((column) => (
                <TransactionHeaderCell key={column} column={column} />
              ))}
            </TableRow>
          </TableHead>
          <VirtualizedTableBody
            estimatedRowHeight={65}
            virtualizationThreshold={15}
          >
            {rows}
          </VirtualizedTableBody>
        </Table>
      </DataTableShell>
    </TokenTransferModalProvider>
  );
}

// Mobile card component for user transactions (fetches data)
type UserTransactionCardProps = {
  version: number;
  address?: string;
};

const UserTransactionCard = React.memo(function UserTransactionCard({
  version,
  address,
}: UserTransactionCardProps) {
  const {t} = useTranslation();
  const theme = useTheme();
  const {
    data: transaction,
    isError,
    isPending,
    refetch,
  } = useGetTransaction(version.toString());

  if (isError) {
    return (
      <Paper
        sx={{
          px: 2,
          py: 1.5,
          mb: 1,
          backgroundColor: theme.palette.background.paper,
          borderRadius: 2,
        }}
      >
        <Stack
          direction="row"
          spacing={1}
          sx={{alignItems: "center", justifyContent: "space-between"}}
        >
          <Box>
            <RouterLink
              to={`/txn/${version}`}
              underline="hover"
              sx={{fontWeight: 600, fontSize: "0.875rem"}}
            >
              {version}
            </RouterLink>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{display: "block"}}
            >
              {t("notFound.transactionLoad")}
            </Typography>
          </Box>
          <Button
            size="small"
            variant="outlined"
            startIcon={<RefreshIcon fontSize="small" />}
            onClick={() => {
              void refetch();
            }}
          >
            {t("common.tryAgain")}
          </Button>
        </Stack>
      </Paper>
    );
  }

  if (isPending || !transaction) {
    return <TransactionCardSkeleton />;
  }

  return <TransactionCard transaction={transaction} address={address} />;
});

type UserTransactionsTableProps = {
  versions: number[];
  columns?: TransactionColumn[];
  address?: string;
  isLoading?: boolean;
};

export function UserTransactionsTable({
  versions,
  columns = DEFAULT_COLUMNS,
  address,
  isLoading = false,
}: UserTransactionsTableProps) {
  const {t} = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const networkValue = useNetworkValue();
  const aptosClient = useAptosClient();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();

  // Hydrate the entire page in a single batched Indexer GraphQL query instead
  // of firing 20-25 parallel per-row fullnode REST calls. Rows that require
  // fullnode-only payloads (e.g. scripts, multisig, encrypted, non-FA object
  // transfers, or truncated slices) fall back individually to throttled REST.
  const summariesQuery = useGetUserTransactionSummaries(versions, {
    enabled: isGraphqlSupported && versions.length > 0,
  });
  const waitingForSummaries =
    isGraphqlSupported &&
    versions.length > 0 &&
    summariesQuery.isPending &&
    !summariesQuery.isError;
  const summaries =
    isGraphqlSupported && !summariesQuery.isError
      ? summariesQuery.data
      : undefined;

  const fallbackCount = useMemo(() => {
    if (waitingForSummaries) return 0;
    return versions.reduce(
      (count, version) => count + (summaries?.has(version) ? 0 : 1),
      0,
    );
  }, [waitingForSummaries, versions, summaries]);

  // Seed the fullnode's oldest_ledger_version once before mounting multiple
  // REST fallback rows so historical tables route pruned versions straight to
  // archive instead of firing parallel 410s against the fullnode.
  const needsWatermarkSeed =
    !waitingForSummaries &&
    fallbackCount > 1 &&
    Boolean(networkValue) &&
    !hasFreshPrunedWatermark(networkValue);
  const watermarkQuery = useQuery({
    queryKey: ["ledgerInfo", networkValue],
    queryFn: () => getLedgerInfo(aptosClient),
    enabled: needsWatermarkSeed,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const waitingForWatermark =
    needsWatermarkSeed && watermarkQuery.isPending && !watermarkQuery.isError;

  if (
    (isLoading && versions.length === 0) ||
    waitingForSummaries ||
    waitingForWatermark
  ) {
    const skeletonCount =
      versions.length > 0 ? Math.min(versions.length, 25) : 8;
    if (isMobile) {
      return (
        <Box aria-busy="true" aria-label={t("common.loadingTransactions")}>
          {Array.from({length: skeletonCount}, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
            <TransactionCardSkeleton key={i} />
          ))}
        </Box>
      );
    }
    return (
      <TokenTransferModalProvider>
        <DataTableShell>
          <Table
            aria-label={t("common.loadingTransactions")}
            data-entity-type="transaction"
          >
            <TableHead>
              <TableRow>
                {columns.map((column) => (
                  <TransactionHeaderCell key={column} column={column} />
                ))}
              </TableRow>
            </TableHead>
            <GeneralTableBody>
              {Array.from({length: skeletonCount}, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
                <TransactionRowSkeleton key={i} columnCount={columns.length} />
              ))}
            </GeneralTableBody>
          </Table>
        </DataTableShell>
      </TokenTransferModalProvider>
    );
  }

  // Mobile card view
  if (isMobile) {
    return (
      <TokenTransferModalProvider>
        <Box>
          {versions.map((version) => {
            const summary = summaries?.get(version);
            if (summary) {
              return (
                <TransactionCard
                  key={version}
                  transaction={summary.transaction}
                  address={address}
                  counterpartyOverride={summary.counterparty}
                  indexerActivities={summary.transferActivities}
                />
              );
            }
            return (
              <UserTransactionCard
                key={version}
                version={version}
                address={address}
              />
            );
          })}
        </Box>
      </TokenTransferModalProvider>
    );
  }

  // Desktop table view
  return (
    <TokenTransferModalProvider>
      <DataTableShell>
        <Table
          aria-label={t("common.transactions")}
          data-entity-type="transaction"
        >
          <TableHead>
            <TableRow>
              {columns.map((column) => (
                <TransactionHeaderCell key={column} column={column} />
              ))}
            </TableRow>
          </TableHead>
          <GeneralTableBody>
            {versions.map((version) => {
              const summary = summaries?.get(version);
              if (summary) {
                return (
                  <TransactionRow
                    key={version}
                    transaction={summary.transaction}
                    columns={columns}
                    address={address}
                    counterpartyOverride={summary.counterparty}
                    indexerActivities={summary.transferActivities}
                  />
                );
              }
              return (
                <UserTransactionRow
                  key={version}
                  version={version}
                  columns={columns}
                  address={address}
                />
              );
            })}
          </GeneralTableBody>
        </Table>
      </DataTableShell>
    </TokenTransferModalProvider>
  );
}
