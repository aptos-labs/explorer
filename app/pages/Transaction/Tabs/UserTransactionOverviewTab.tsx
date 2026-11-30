import {Hex} from "@aptos-labs/ts-sdk";
import {LockOutlined, OpenInNew} from "@mui/icons-material";
import {Box, Chip, Link, Stack, useTheme} from "@mui/material";
import * as React from "react";
import type {Types} from "~/types/aptos";
import {useGetAssetMetadata} from "../../../api/hooks/useGetAssetMetadata";
import {
  type CoinDescription,
  useGetCoinList,
} from "../../../api/hooks/useGetCoinList";
import HashButton, {HashType} from "../../../components/HashButton";
import ContentBox from "../../../components/IndividualPageContent/ContentBox";
import ContentRow from "../../../components/IndividualPageContent/ContentRow";
import CurrencyValue, {
  APTCurrencyValue,
} from "../../../components/IndividualPageContent/ContentValue/CurrencyValue";
import GasFeeValue from "../../../components/IndividualPageContent/ContentValue/GasFeeValue";
import GasValue from "../../../components/IndividualPageContent/ContentValue/GasValue";
import IntegerValue from "../../../components/IndividualPageContent/ContentValue/IntegerValue";
import TimestampValue from "../../../components/IndividualPageContent/ContentValue/TimestampValue";
import {LearnMoreTooltip} from "../../../components/IndividualPageContent/LearnMoreTooltip";
import StyledTooltip from "../../../components/StyledTooltip";
import {TransactionStatus} from "../../../components/TransactionStatus";
import {useNetworkName} from "../../../global-config/GlobalConfig";
import {type TranslateVars, useTranslation} from "../../../i18n";
import type {NetworkName} from "../../../lib/constants";
import {standardizeAddress, tryStandardizeAddress} from "../../../utils";
import {extractEntryFunctionPayload} from "../../../utils/cliCommand";
import {
  encryptedStateLabel,
  isEncryptedTransactionPayload,
} from "../../../utils/transactionPayload";
import {parseExpirationTimestamp} from "../../utils";
import {CctpRecipientDisplay} from "../cctp/CctpRecipientDisplay";
import {buildCctpScanUrl} from "../cctp/cctpScan";
import {
  formatAptosCctpRecipient,
  formatCctpRecipient,
} from "../cctp/formatRecipient";
import {
  type CctpBridgeIn,
  type CctpBridgeOut,
  enrichCctpBridgeInActions,
  parseCctpDepositForBurnEvent,
  parseCctpMintAndWithdrawEvent,
} from "../cctp/parseCctpEvents";
import {
  type ConfidentialAssetAction,
  confidentialAssetEventParsers,
  parseConfidentialAssetFromPayload,
} from "../confidentialAsset/parseConfidentialAssetEvents";
import {
  type FungibleAssetBurn,
  parseFungibleAssetBurnEvent,
} from "../fungibleAsset/parseFungibleAssetBurnEvent";
import {getLearnMoreTooltip} from "../helpers";
import {
  parseThalaCollectFeesEvent,
  type ThalaCollectFees,
} from "../thala/parseThalaCollectFeesEvent";
import {
  findCoinData,
  getTransactionAmount,
  getTransactionCounterparty,
} from "../utils";
import {
  FungibleAssetAmount,
  FungibleAssetChip,
} from "./Components/FungibleAssetDisplay";
import SignatureOverviewTable from "./Components/SignatureOverviewTable";
import TransactionArguments from "./Components/TransactionArguments";
import TransactionBlockRow from "./Components/TransactionBlockRow";
import TransactionFunction from "./Components/TransactionFunction";

type EconiaState = {
  orderID: string | undefined;
  placeSwapOrder: Types.Event | undefined;
  fills: Types.Event[];
  hasCancelOrder: boolean;
};

type AssetData = {
  asset: string;
  amount: number | string;
};

// Fetched from https://aptos-mainnet-econia.nodeinfra.com/markets
// Update this once econia adds more markets
const ECONIA_MARKETS = [
  {
    market_id: 7,
    base_account_address: "0x1",
    base_module_name: "aptos_coin",
    base_struct_name: "AptosCoin",
    quote_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    quote_module_name: "asset",
    quote_struct_name: "USDC",
    tick_size: 1,
    lot_size: 100000,
  },
  {
    market_id: 8,
    base_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    base_module_name: "asset",
    base_struct_name: "WETH",
    quote_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    quote_module_name: "asset",
    quote_struct_name: "USDC",
    tick_size: 1,
    lot_size: 100,
  },
  {
    market_id: 12,
    base_account_address:
      "0x5e975e7f36f2658d4cf146142899c659464a3e0d90f0f4d5f8b2447173c06ef6",
    base_module_name: "EDOG",
    base_struct_name: "EDOG",
    quote_account_address: "0x1",
    quote_module_name: "aptos_coin",
    quote_struct_name: "AptosCoin",
    tick_size: 1,
    lot_size: 1000000,
  },
  {
    market_id: 2,
    base_account_address:
      "0x5e156f1207d0ebfa19a9eeff00d62a282278fb8719f4fab3a586a0a2c0fffbea",
    base_module_name: "coin",
    base_struct_name: "T",
    quote_account_address: "0x1",
    quote_module_name: "aptos_coin",
    quote_struct_name: "AptosCoin",
    tick_size: 2,
    lot_size: 2,
  },
  {
    market_id: 3,
    base_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    base_module_name: "asset",
    base_struct_name: "USDC",
    quote_account_address: "0x1",
    quote_module_name: "aptos_coin",
    quote_struct_name: "AptosCoin",
    tick_size: 1,
    lot_size: 100,
  },
  {
    market_id: 9,
    base_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    base_module_name: "asset",
    base_struct_name: "USDT",
    quote_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    quote_module_name: "asset",
    quote_struct_name: "USDC",
    tick_size: 10,
    lot_size: 1000000,
  },
  {
    market_id: 6,
    base_account_address: "0x1",
    base_module_name: "aptos_coin",
    base_struct_name: "AptosCoin",
    quote_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    quote_module_name: "asset",
    quote_struct_name: "USDT",
    tick_size: 1,
    lot_size: 100,
  },
  {
    market_id: 5,
    base_account_address: "0x1",
    base_module_name: "aptos_coin",
    base_struct_name: "AptosCoin",
    quote_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    quote_module_name: "asset",
    quote_struct_name: "USDT",
    tick_size: 100,
    lot_size: 1,
  },
  {
    market_id: 1,
    base_account_address:
      "0x5e156f1207d0ebfa19a9eeff00d62a282278fb8719f4fab3a586a0a2c0fffbea",
    base_module_name: "coin",
    base_struct_name: "T",
    quote_account_address: "0x1",
    quote_module_name: "aptos_coin",
    quote_struct_name: "AptosCoin",
    tick_size: 1,
    lot_size: 1,
  },
  {
    market_id: 4,
    base_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    base_module_name: "asset",
    base_struct_name: "USDC",
    quote_account_address: "0x1",
    quote_module_name: "aptos_coin",
    quote_struct_name: "AptosCoin",
    tick_size: 10,
    lot_size: 1000,
  },
  {
    market_id: 10,
    base_account_address:
      "0xe4ccb6d39136469f376242c31b34d10515c8eaaa38092f804db8e08a8f53c5b2",
    base_module_name: "assets_v1",
    base_struct_name: "EchoCoin002",
    quote_account_address:
      "0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa",
    quote_module_name: "asset",
    quote_struct_name: "USDT",
    tick_size: 1,
    lot_size: 1000000000,
  },
  {
    market_id: 11,
    base_account_address:
      "0xe4ccb6d39136469f376242c31b34d10515c8eaaa38092f804db8e08a8f53c5b2",
    base_module_name: "assets_v1",
    base_struct_name: "EchoCoin002",
    quote_account_address: "0x1",
    quote_module_name: "aptos_coin",
    quote_struct_name: "AptosCoin",
    tick_size: 1,
    lot_size: 1000000000,
  },
];

const ECONIA_CONTRACT =
  "0xc0deb00c405f84c85dc13442e305df75d1288100cdd82675695f6148c7ece51c";

const TEXT_DECODER = new TextDecoder();

function UserTransferOrInteractionRows({
  transaction,
}: {
  transaction: Types.Transaction;
}) {
  const counterparty = getTransactionCounterparty(transaction);
  const payload = extractEntryFunctionPayload(transaction);
  let smartContractAddress: string | undefined;
  if (payload?.function.includes("::")) {
    smartContractAddress = standardizeAddress(payload.function.split("::")[0]);
  }
  return (
    <>
      {counterparty && counterparty.role === "receiver" && (
        <ContentRow
          titleKey="fields.receiver"
          value={
            <HashButton hash={counterparty.address} type={HashType.ACCOUNT} />
          }
          tooltip={getLearnMoreTooltip("receiver")}
        />
      )}
      {smartContractAddress && (
        <ContentRow
          titleKey="fields.smartContract"
          value={
            <HashButton hash={smartContractAddress} type={HashType.ACCOUNT} />
          }
          tooltip={getLearnMoreTooltip("smartContract")}
        />
      )}
    </>
  );
}

function TransactionFunctionRow({
  transaction,
}: {
  transaction: Types.Transaction;
}) {
  return (
    <ContentRow
      titleKey="fields.function"
      value={<TransactionFunction transaction={transaction} />}
      tooltip={getLearnMoreTooltip("function")}
    />
  );
}

function TxnCopy({
  messageKey,
  vars,
}: {
  messageKey: string;
  vars?: TranslateVars;
}) {
  const {t} = useTranslation();
  return <span>{t(messageKey, vars)}</span>;
}

function CctpScanLink({href}: {href: string}) {
  const {t} = useTranslation();
  return (
    <Link
      href={href}
      underline="none"
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("txn.action.openCctpWormholeAria")}
      sx={{fontSize: 12}}
    >
      {t("txn.action.onCctp")}
      <OpenInNew sx={{fontSize: 12}} />
    </Link>
  );
}

function TransactionEncryptionRow({
  transaction,
}: {
  transaction: Types.Transaction;
}) {
  const {t} = useTranslation();
  if (
    !("payload" in transaction) ||
    !isEncryptedTransactionPayload(transaction.payload)
  ) {
    return null;
  }
  const {payload} = transaction;
  const stateColor =
    payload.encrypted_state === "decrypted"
      ? "success"
      : payload.encrypted_state === "failed_decryption"
        ? "warning"
        : "default";
  return (
    <ContentRow
      titleKey="fields.encryption"
      value={
        <Stack direction="row" spacing={1} useFlexGap sx={{flexWrap: "wrap"}}>
          <Chip
            icon={<LockOutlined />}
            label={t("payload.encryptedPayload")}
            size="small"
          />
          <Chip
            color={stateColor}
            label={encryptedStateLabel(payload.encrypted_state, t)}
            size="small"
            variant="outlined"
          />
          {payload.encryption_epoch != null &&
            payload.encryption_epoch !== "" && (
              <Chip
                label={t("payload.epochChip", {
                  epoch: payload.encryption_epoch,
                })}
                size="small"
                variant="outlined"
              />
            )}
        </Stack>
      }
      tooltip={getLearnMoreTooltip("encrypted_payload")}
    />
  );
}

function TransactionArgumentsRow({
  transaction,
}: {
  transaction: Types.Transaction;
}) {
  const payload = extractEntryFunctionPayload(transaction);
  if (!payload) return null;
  if (payload.arguments.length === 0 && payload.type_arguments.length === 0) {
    return null;
  }
  return (
    <ContentRow
      titleKey="fields.arguments"
      titleLayout="fit"
      value={<TransactionArguments transaction={transaction} />}
      tooltip={getLearnMoreTooltip("arguments")}
    />
  );
}

function TransactionAmountRow({transaction}: {transaction: Types.Transaction}) {
  const amount = getTransactionAmount(transaction);

  return (
    <ContentRow
      titleKey="fields.amount"
      value={
        amount !== undefined ? (
          <APTCurrencyValue amount={amount.toString()} />
        ) : null
      }
      tooltip={getLearnMoreTooltip("amount")}
    />
  );
}

type EventAction =
  | Swap
  | AddLiquidity
  | RemoveLiquidity
  | ClaimFeesAndRewards
  | TokenMint
  | TokenBurn
  | FungibleAssetBurn
  | ThalaCollectFees
  | LiquidStaking
  | ObjectTransfer
  | FungibleAssetTransfer
  | LegacyTokenDeposit
  | LegacyTokenWithdraw
  | CctpBridgeOut
  | CctpBridgeIn
  | DecibelPerpOrder
  | DecibelPerpDeposit
  | DecibelPerpWithdraw
  | ConfidentialAssetAction;

type Swap = {
  actionType: "swap";
  dex:
    | "0x48271d39d0b05bd6efca2278f22277d6fcc375504f9839fd73f74ace240861af" // "ThalaSwap v1"
    | "0x007730cd28ee1cdc9e999336cbc430f99e7c44397c0aa77516f6f23a78559bb5" // "ThalaSwap v2"
    | "0x075b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920" // "ThalaSwap CL"
    | "0x190d44266241744264b964a37b8f09863167a12d3e70cda39376cfb4e3561e12" // "Liquidswap v0"
    | "0x163df34fccbf003ce219d3f1d9e70d140b60622cb9dd47599c25fb2f797ba6e" // "Liquidswap v0.5"
    | "0xc7efb4076dbe143cbcd98cfaaa929ecfc8f299203dfff63b95ccb6bfe19850fa" // "PancakeSwap"
    | "0x31a6675cbe84365bf2b0cbce617ece6c47023ef70826533bde5203d32171dc3c" // "SushiSwap"
    | "0x16fe2df00ea7dde4a63409201f7f4e536bde7bb7335526a35d05111e68aa322c" // "AnimeSwap"
    | "0xc7ea756470f72ae761b7986e4ed6fd409aad183b1b2d3d2f674d979852f45c4b" // "Obric"
    | "0xbd35135844473187163ca197ca93b2ab014370587bb0ed3befff9e902d6bb541" // "Aux Exchange"
    | "0x4bf51972879e3b95c4781a5cdcb9e1ee24ef483e7d22f2d903626f126df62bd1" // "Cellana Finance"
    | "0xc727553dd5019c4887581f0a89dca9c8ea400116d70e9da7164897812c6646e" // "Thetis Market"
    | "0xec42a352cc65eca17a9fa85d0fc602295897ed6b8b8af6a6c79ef490eb8f9eba" // "Cetus 1"
    | "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c" // "Hyperion"
    | "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a" // "Tapp"
    | "0x12169b6e1bf75ab1a2b2d987d20f8dd4c191e5dbc2066cb7e9af40b1fa7fb659" // "Earnium"
    | "0xc0deb00c405f84c85dc13442e305df75d1288100cdd82675695f6148c7ece51c"; // "Econia"
  amountIn: number;
  amountOut: number;
  assetIn: string;
  assetOut: string;
};

type AddLiquidity = {
  actionType: "add liquidity";
  dex:
    | "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c" // "Hyperion"
    | "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a" // "Tapp"
    | "0x075b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920"; // "ThalaSwap CL"
  assetData: AssetData[];
};

type RemoveLiquidity = {
  actionType: "remove liquidity";
  dex:
    | "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c" // "Hyperion"
    | "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a" // "Tapp"
    | "0x075b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920"; // "ThalaSwap CL"
  assetData: AssetData[];
};

type ClaimFeesAndRewards = {
  actionType: "claim fees" | "claim rewards";
  dex:
    | "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c" // "Hyperion"
    | "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a"; // "Tapp"
  assetData: AssetData[];
};

type LiquidStaking = {
  actionType: "liquid staking";
  subActionType:
    | "mint"
    | "stake"
    | "unstake"
    | "request"
    | "withdraw"
    | "cancel";
  dex:
    | "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a" // "Amnis"
    | "0x6f8ca77dd0a4c65362f475adb1c26ae921b1d75aa6b70e53d0e340efd7d8bc80" // "TruFi"
    | "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6" // "ThalaLSD"
    | "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f"; // "Kofi"
  assetData: AssetData[];
};

type TokenMint = {
  actionType: "token mint";
  collection_address: string;
  token_address: string;
};
type TokenBurn = {
  actionType: "token burn";
  previous_owner: string;
  collection_address: string;
  token_address: string;
};

type ObjectTransfer = {
  actionType: "object transfer";
  address: string;
  from: string;
  to: string;
};

type FungibleAssetTransfer = {
  actionType: "fungible asset transfer";
  from: string;
  to: string;
  metadata: string;
  amount: string;
};

type LegacyTokenDeposit = {
  actionType: "legacy token deposit";
  address: string;
  amount: string;
  id: {
    property_version: string;
    token_data_id: {
      creator: string;
      collection: string;
      name: string;
    };
  };
};

type LegacyTokenWithdraw = {
  actionType: "legacy token withdraw";
  address: string;
  amount: string;
  id: {
    property_version: string;
    token_data_id: {
      creator: string;
      collection: string;
      name: string;
    };
  };
};

const DECIBEL_CONTRACT =
  "0x50ead22afd6ffd9769e3b3d6e0e64a2a350d68e8b102c4e72e33d0b8cfdfdb06";

type DecibelPerpOrder = {
  actionType: "perp order";
  dex: typeof DECIBEL_CONTRACT;
  orderType: "limit" | "market" | "cancel" | "bulk" | "twap";
  side: "buy" | "sell" | undefined;
  market: string;
  size: string | undefined;
  price: string | undefined;
};

type DecibelPerpDeposit = {
  actionType: "perp deposit";
  dex: typeof DECIBEL_CONTRACT;
  amount: string;
  asset: string;
  subaccount: string;
};

type DecibelPerpWithdraw = {
  actionType: "perp withdraw";
  dex: typeof DECIBEL_CONTRACT;
  amount: string;
  asset: string;
  subaccount: string;
};

const parsers = [
  parseTokenMintEvent,
  parseTokenBurnEvent,
  parseObjectTransferEvent,
  parseLegacyTokenWithdrawEvent,
  parseLegacyTokenDepositEvent,

  // swap / liquidity actions
  parseThalaSwapV1Event,
  parseThalaSwapV2Event,
  parseThalaCLEvent,
  (event: Types.Event) =>
    parseLiquidswapV0Event(
      event,
      "0x190d44266241744264b964a37b8f09863167a12d3e70cda39376cfb4e3561e12", // Liquidswap v0
    ),
  (event: Types.Event) =>
    parseLiquidswapV0Event(
      event,
      "0x163df34fccbf003ce219d3f1d9e70d140b60622cb9dd47599c25fb2f797ba6e", // Liquidswap v0.5
    ),
  (event: Types.Event) =>
    parseBasicSwapEvent(
      event,
      "0xc7efb4076dbe143cbcd98cfaaa929ecfc8f299203dfff63b95ccb6bfe19850fa", // PancakeSwap
    ),
  (event: Types.Event) =>
    parseBasicSwapEvent(
      event,
      "0x31a6675cbe84365bf2b0cbce617ece6c47023ef70826533bde5203d32171dc3c", // SushiSwap
    ),
  (event: Types.Event) =>
    parseBasicSwapEvent(
      event,
      "0x16fe2df00ea7dde4a63409201f7f4e536bde7bb7335526a35d05111e68aa322c", // AnimeSwap
    ),
  parseOrbicSwapEvent,
  parseAuxEvent,
  parseCellanaEvent,
  parseThetisSwapEvent,
  parseCetusSwapEvent,
  parseHyperionEvent,
  parseTappEvent,
  parseEarniumEvent,
  parseCctpDepositForBurnEvent,
  parseCctpMintAndWithdrawEvent,

  // confidential asset
  ...confidentialAssetEventParsers,

  // staking / unstaking actions
  parseAmisLSDEvent,
  parseTruFiLSDEvent,
  parseThalaLSDEvent,
  parseKofiLSDEvent,

  // perps
  parseDecibelOrderEvent,
];

function extractObjectInner(arg: unknown): string {
  if (typeof arg === "object" && arg !== null && "inner" in arg) {
    return (arg as {inner: string}).inner;
  }
  return String(arg);
}

/**
 * Resolve the owner of a FungibleStore from the transaction's write-set
 * changes by finding the ObjectCore at the store address.
 */
function resolveStoreOwnerFromChanges(
  transaction: Types.Transaction,
  storeAddr: string,
): string | undefined {
  if (!("changes" in transaction)) return undefined;
  const changes = (transaction as {changes: Types.WriteSetChange[]}).changes;

  const normalised = tryStandardizeAddress(storeAddr);
  if (!normalised) return undefined;

  for (const change of changes) {
    if (change.type !== "write_resource" && change.type !== "create_resource")
      continue;
    const c = change as {address: string; data: {type: string; data: unknown}};
    if (
      tryStandardizeAddress(c.address) === normalised &&
      c.data.type === "0x1::object::ObjectCore"
    ) {
      return (c.data.data as {owner: string}).owner;
    }
  }
  return undefined;
}

/**
 * Resolve the metadata address for a FungibleStore from the transaction's
 * write-set changes.
 */
function resolveStoreMetadataFromChanges(
  transaction: Types.Transaction,
  storeAddr: string,
): string | undefined {
  if (!("changes" in transaction)) return undefined;
  const changes = (transaction as {changes: Types.WriteSetChange[]}).changes;

  const normalised = tryStandardizeAddress(storeAddr);
  if (!normalised) return undefined;

  for (const change of changes) {
    if (change.type !== "write_resource" && change.type !== "create_resource")
      continue;
    const c = change as {address: string; data: {type: string; data: unknown}};
    if (
      tryStandardizeAddress(c.address) === normalised &&
      c.data.type === "0x1::fungible_asset::FungibleStore"
    ) {
      const storeData = c.data.data as {metadata: {inner: string}};
      return storeData.metadata.inner;
    }
  }
  return undefined;
}

function parseFungibleAssetTransferFromPayload(
  transaction: Types.Transaction,
): FungibleAssetTransfer | FungibleAssetTransfer[] | undefined {
  if (
    !("sender" in transaction) ||
    !("success" in transaction) ||
    !transaction.success
  ) {
    return undefined;
  }

  const payload = extractEntryFunctionPayload(transaction);
  if (!payload) return undefined;
  const args = payload.arguments;
  const sender = (transaction as {sender: string}).sender;
  const fn = payload.function;

  // 0x1::aptos_account::transfer_fungible_assets(metadata, to, amount)
  // 0x1::primary_fungible_store::transfer(metadata, recipient, amount)
  if (
    fn === "0x1::aptos_account::transfer_fungible_assets" ||
    fn === "0x1::primary_fungible_store::transfer"
  ) {
    if (args.length < 3) return undefined;
    return {
      actionType: "fungible asset transfer",
      from: sender,
      to: String(args[1]),
      metadata: extractObjectInner(args[0]),
      amount: String(args[2]),
    };
  }

  // 0x1::fungible_asset::transfer(from_store, to_store, amount)
  // 0x1::dispatchable_fungible_asset::transfer(from_store, to_store, amount)
  if (
    fn === "0x1::fungible_asset::transfer" ||
    fn === "0x1::dispatchable_fungible_asset::transfer"
  ) {
    if (args.length < 3) return undefined;
    const toStoreAddr = extractObjectInner(args[1]);
    const to = resolveStoreOwnerFromChanges(transaction, toStoreAddr);
    const metadata = resolveStoreMetadataFromChanges(transaction, toStoreAddr);
    if (!to) return undefined;
    return {
      actionType: "fungible asset transfer",
      from: sender,
      to,
      metadata: metadata ?? toStoreAddr,
      amount: String(args[2]),
    };
  }

  // 0x1::aptos_account::batch_transfer_fungible_assets(metadata, recipients[], amounts[])
  if (fn === "0x1::aptos_account::batch_transfer_fungible_assets") {
    if (args.length < 3) return undefined;
    const metadata = extractObjectInner(args[0]);
    const recipients = args[1];
    const amounts = args[2];
    if (!Array.isArray(recipients) || !Array.isArray(amounts)) return undefined;
    if (recipients.length === 0 || recipients.length !== amounts.length)
      return undefined;

    return recipients.map((recipient, i) => ({
      actionType: "fungible asset transfer" as const,
      from: sender,
      to: String(recipient),
      metadata,
      amount: String(amounts[i]),
    }));
  }

  return undefined;
}

export function TransactionActionsRow({
  transaction,
}: {
  transaction: Types.Transaction;
}) {
  const networkName = useNetworkName();
  const events: Types.Event[] =
    "events" in transaction ? transaction.events : [];

  const actions: EventAction[] = [];
  const econiaState: EconiaState = {
    orderID: undefined,
    placeSwapOrder: undefined,
    hasCancelOrder: false,
    fills: [],
  };

  for (let i = 0; i < events.length; i++) {
    const event = events[i];

    // Try single-event parsers first
    for (const parse of parsers) {
      const result = parse(event);
      if (result) {
        actions.push(result);
      }
    }

    if ("success" in transaction && transaction.success) {
      const burn = parseFungibleAssetBurnEvent(event, networkName);
      if (burn) actions.push(burn);
      const collectedFees = parseThalaCollectFeesEvent(
        event,
        transaction.changes,
      );
      if (collectedFees) actions.push(collectedFees);
    }

    // Try Econia parser
    if (event.type.startsWith(ECONIA_CONTRACT)) {
      const ready =
        i === events.length - 1 ||
        !events[i + 1].type.startsWith(ECONIA_CONTRACT) ||
        events[i + 1].type !== `${ECONIA_CONTRACT}::user::FillEvent`;
      const econiaResult = parseEconiaEvent(event, econiaState, ready);
      if (econiaResult) {
        actions.push(econiaResult);

        // Reset Econia state
        econiaState.orderID = undefined;
        econiaState.placeSwapOrder = undefined;
        econiaState.hasCancelOrder = false;
        econiaState.fills = [];
      }
    }
  }

  // Parse FA transfer actions from payload (these functions don't emit transfer events)
  const faTransferResult = parseFungibleAssetTransferFromPayload(transaction);
  if (faTransferResult) {
    if (Array.isArray(faTransferResult)) {
      actions.push(...faTransferResult);
    } else {
      actions.push(faTransferResult);
    }
  }

  // Parse Decibel perps actions from payload
  const decibelResult = parseDecibelPerpFromPayload(transaction);
  if (decibelResult) {
    actions.push(decibelResult);
  }

  const confidentialFromEvents = actions.filter(
    (action): action is ConfidentialAssetAction =>
      action.actionType === "confidential asset",
  );
  const confidentialFromPayload = parseConfidentialAssetFromPayload(
    transaction,
    confidentialFromEvents,
  );
  if (confidentialFromPayload.length > 0) {
    actions.push(...confidentialFromPayload);
  }

  const {data: coinData} = useGetCoinList();
  const enrichedActions = enrichCctpBridgeInActions(events, actions);

  return (
    <ContentRow
      titleKey="fields.actions"
      // biome-ignore lint/suspicious/useIterableCallbackReturn: all union cases are covered
      value={enrichedActions.map((action, i) => {
        switch (action.actionType) {
          case "swap":
            return swapAction(coinData, action, i);
          case "add liquidity":
            return liquidityAction(coinData, action, i);
          case "remove liquidity":
            return liquidityAction(coinData, action, i);
          case "claim fees":
            return claimAction(coinData, action, i);
          case "claim rewards":
            return claimAction(coinData, action, i);
          case "liquid staking":
            return liquidStakingAction(coinData, action, i);
          case "token mint":
            return nftMintAction(action, i);
          case "token burn":
            return nftBurnAction(action, i);
          case "fungible asset burn":
            return fungibleAssetBurnAction(action, i);
          case "object transfer":
            return objectTransferAction(action, i);
          case "fungible asset transfer":
            return fungibleAssetTransferAction(coinData, action, i);
          case "legacy token withdraw":
            return legacyTokenWithdrawAction(action, i);
          case "legacy token deposit":
            return legacyTokenDepositAction(action, i);
          case "cctp bridge out":
            return cctpBridgeOutAction(
              transaction.hash,
              networkName,
              coinData,
              action,
              i,
            );
          case "cctp bridge in":
            return cctpBridgeInAction(coinData, action, i);
          case "perp order":
            return decibelPerpOrderAction(action, i);
          case "perp deposit":
            return decibelPerpDepositAction(coinData, action, i);
          case "perp withdraw":
            return decibelPerpWithdrawAction(coinData, action, i);
          case "confidential asset":
            return confidentialAssetAction(coinData, action, i);
        }
      })}
      tooltip={
        <LearnMoreTooltip text="Community-curated interpretations of the transaction." />
      }
    />
  );
}

type UserTransactionOverviewTabProps = {
  transaction: Types.Transaction;
};

export default function UserTransactionOverviewTab({
  transaction,
}: UserTransactionOverviewTabProps) {
  const theme = useTheme();
  // TODO: Get off SDK V1, this is just a patch
  const transactionData = transaction as Types.Transaction_UserTransaction & {
    replay_protection_nonce?: string;
  };

  // TODO: pass into gas fee value to reduce searches
  const feeStatement = transactionData?.events?.find(
    (e) => e.type === "0x1::transaction_fee::FeeStatement",
  );
  let feePayer: string | undefined;
  if (
    transactionData?.signature &&
    "fee_payer_address" in transactionData.signature
  ) {
    feePayer = transactionData.signature.fee_payer_address;
  }

  let secondarySigners: string[] | undefined;
  if (
    transactionData?.signature &&
    "secondary_signer_addresses" in transactionData.signature
  ) {
    secondarySigners = transactionData.signature.secondary_signer_addresses;
  }

  return (
    <Box
      sx={{
        marginBottom: 3,
      }}
    >
      <ContentBox sx={{padding: 4}}>
        <ContentRow
          titleKey="fields.version"
          value={
            <Box sx={{fontWeight: 600}}>
              <IntegerValue value={transactionData.version} copyable />
            </Box>
          }
          tooltip={getLearnMoreTooltip("version")}
        />
        <ContentRow
          titleKey="fields.status"
          value={<TransactionStatus success={transactionData.success} />}
          tooltip={getLearnMoreTooltip("status")}
        />
        <ContentRow
          titleKey="fields.sender"
          value={
            <HashButton hash={transactionData.sender} type={HashType.ACCOUNT} />
          }
          tooltip={getLearnMoreTooltip("sender")}
        />
        {feePayer && (
          <ContentRow
            titleKey="fields.feePayer"
            value={<HashButton hash={feePayer} type={HashType.ACCOUNT} />}
            tooltip={getLearnMoreTooltip("fee_payer")}
          />
        )}
        {secondarySigners && secondarySigners.length > 0 && (
          <ContentRow
            titleKey="fields.secondarySigners"
            value={secondarySigners.map((address) => (
              <HashButton
                key={address}
                hash={address}
                type={HashType.ACCOUNT}
              />
            ))}
            tooltip={getLearnMoreTooltip("secondary_signers")}
          />
        )}
        <UserTransferOrInteractionRows transaction={transactionData} />
        <TransactionFunctionRow transaction={transactionData} />
        <TransactionEncryptionRow transaction={transactionData} />
        <TransactionArgumentsRow transaction={transactionData} />
        <TransactionAmountRow transaction={transactionData} />
        <TransactionActionsRow transaction={transactionData} />
      </ContentBox>
      <ContentBox>
        <TransactionBlockRow version={transactionData.version} />
        {!transactionData?.replay_protection_nonce && (
          <ContentRow
            titleKey="fields.sequenceNumber"
            value={<IntegerValue value={transactionData.sequence_number} />}
            tooltip={getLearnMoreTooltip("sequence_number")}
          />
        )}
        {transactionData?.replay_protection_nonce && (
          <ContentRow
            titleKey="fields.replayProtectionNonce"
            value={transactionData.replay_protection_nonce}
            tooltip={getLearnMoreTooltip("replay_protection_nonce")}
          />
        )}
        <ContentRow
          titleKey="fields.expirationTimestamp"
          value={
            <TimestampValue
              timestamp={parseExpirationTimestamp(
                transactionData.expiration_timestamp_secs,
              )}
              ensureMilliSeconds={false}
            />
          }
          tooltip={getLearnMoreTooltip("expiration_timestamp_secs")}
        />
        <ContentRow
          titleKey="fields.timestamp"
          value={
            <TimestampValue
              timestamp={transactionData.timestamp}
              ensureMilliSeconds
            />
          }
          tooltip={getLearnMoreTooltip("timestamp")}
        />
        <ContentRow
          titleKey="fields.gasFee"
          value={
            <GasFeeValue
              gasUsed={transactionData.gas_used}
              gasUnitPrice={transactionData.gas_unit_price}
              showGasUsed
              transactionData={transactionData}
            />
          }
          tooltip={getLearnMoreTooltip("gas_fee")}
        />
        {(feeStatement?.data?.storage_fee_refund_octas ?? 0) > 0 ? (
          <>
            <ContentRow
              titleKey="fields.storageRefund"
              value={
                <GasFeeValue
                  gasUsed={transactionData.gas_used}
                  gasUnitPrice={transactionData.gas_unit_price}
                  showGasUsed
                  transactionData={transactionData}
                  storageRefund={true}
                />
              }
              tooltip={getLearnMoreTooltip("storage_refund")}
            />
            <ContentRow
              titleKey="fields.netGasChanges"
              value={
                <GasFeeValue
                  gasUsed={transactionData.gas_used}
                  gasUnitPrice={transactionData.gas_unit_price}
                  showGasUsed
                  transactionData={transactionData}
                  netGasCost
                />
              }
              tooltip={getLearnMoreTooltip("net_gas_fee")}
            />
          </>
        ) : null}
        <ContentRow
          titleKey="fields.gasUnitPrice"
          value={
            <>
              <APTCurrencyValue amount={transactionData.gas_unit_price} />{" "}
              <span style={{color: theme.palette.text.secondary}}>
                ({transactionData.gas_unit_price} Octas)
              </span>
            </>
          }
          tooltip={getLearnMoreTooltip("gas_unit_price")}
        />
        <ContentRow
          titleKey="fields.maxGasLimit"
          value={<GasValue gas={transactionData.max_gas_amount} />}
          tooltip={getLearnMoreTooltip("max_gas_amount")}
        />
        <ContentRow
          titleKey="fields.vmStatus"
          value={transactionData.vm_status}
          tooltip={getLearnMoreTooltip("vm_status")}
        />
      </ContentBox>
      <ContentBox>
        <ContentRow
          titleKey="fields.signature"
          value={
            <SignatureOverviewTable signature={transactionData.signature} />
          }
          tooltip={getLearnMoreTooltip("signature")}
        />
        {transactionData.state_change_hash ? (
          <ContentRow
            titleKey="fields.stateChangeHash"
            value={transactionData.state_change_hash}
            tooltip={getLearnMoreTooltip("state_change_hash")}
          />
        ) : null}
        {transactionData.event_root_hash ? (
          <ContentRow
            titleKey="fields.eventRootHash"
            value={transactionData.event_root_hash}
            tooltip={getLearnMoreTooltip("event_root_hash")}
          />
        ) : null}
        {transactionData.accumulator_root_hash ? (
          <ContentRow
            titleKey="fields.accumulatorRootHash"
            value={transactionData.accumulator_root_hash}
            tooltip={getLearnMoreTooltip("accumulator_root_hash")}
          />
        ) : null}
      </ContentBox>
    </Box>
  );
}

const SwapActionContent = ({
  action,
  coinData,
}: {
  action: Swap;
  coinData: {data: CoinDescription[]} | undefined;
}) => {
  const {data: assetInMetadata} = useGetAssetMetadata(action.assetIn);
  const {data: assetOutMetadata} = useGetAssetMetadata(action.assetOut);

  // Try coinData first
  const assetInCoin = findCoinData(coinData?.data ?? [], action.assetIn);
  const assetOutCoin = findCoinData(coinData?.data ?? [], action.assetOut);

  // Use coinData decimals if available, otherwise fall back to metadata, then default to 0
  const inDecimals = assetInCoin?.decimals ?? assetInMetadata?.decimals ?? 0;
  const outDecimals = assetOutCoin?.decimals ?? assetOutMetadata?.decimals ?? 0;

  return (
    <Box
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.swapped" />
        <CurrencyValue amount={String(action.amountIn)} decimals={inDecimals} />
        <HashButton
          hash={action.assetIn}
          type={
            action.assetIn.includes("::")
              ? HashType.COIN
              : HashType.FUNGIBLE_ASSET
          }
          img={assetInCoin?.logoUrl}
          size="small"
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.for" />
        <CurrencyValue
          amount={String(action.amountOut)}
          decimals={outDecimals}
        />
        <HashButton
          hash={action.assetOut}
          type={
            action.assetOut.includes("::")
              ? HashType.COIN
              : HashType.FUNGIBLE_ASSET
          }
          img={assetOutCoin?.logoUrl}
          size="small"
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const swapAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: Swap,
  i: number,
) => {
  return (
    <SwapActionContent
      key={`action-${i}`}
      action={action}
      coinData={coinData}
    />
  );
};

const LiquidityAssetContent = ({
  asset,
  coinData,
  index,
  totalAssets,
}: {
  asset: AssetData;
  coinData: {data: CoinDescription[]} | undefined;
  index: number;
  totalAssets: number;
}) => {
  const {data: assetMetadata} = useGetAssetMetadata(asset.asset);
  const assetCoin = findCoinData(coinData?.data ?? [], asset.asset);
  const decimals = assetCoin?.decimals ?? assetMetadata?.decimals ?? 0;

  return (
    <React.Fragment>
      <CurrencyValue amount={String(asset.amount)} decimals={decimals} />
      <HashButton
        hash={asset.asset}
        type={
          asset.asset.includes("::") ? HashType.COIN : HashType.FUNGIBLE_ASSET
        }
        img={assetCoin?.logoUrl}
        size="small"
      />
      {index < totalAssets - 2 && ", "}
      {index === totalAssets - 2 && " and "}
    </React.Fragment>
  );
};

const liquidityAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: AddLiquidity | RemoveLiquidity,
  i: number,
) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <span>
          {action.actionType === "add liquidity"
            ? "➕ Add Liquidity"
            : "➖ Remove Liquidity"}
        </span>
        {action.assetData.map((asset, index) => (
          <LiquidityAssetContent
            key={`action-${i}-asset-${asset.asset}`}
            asset={asset}
            coinData={coinData}
            index={index}
            totalAssets={action.assetData.length}
          />
        ))}
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const claimAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: ClaimFeesAndRewards | ThalaCollectFees,
  i: number,
) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <span>
          {action.actionType === "claim fees"
            ? "💰 Claim Fees"
            : "💰 Claim Rewards"}
        </span>
        {action.assetData.map((asset, index) => (
          <LiquidityAssetContent
            key={`action-${i}-asset-${asset.asset}`}
            asset={asset}
            coinData={coinData}
            index={index}
            totalAssets={action.assetData.length}
          />
        ))}
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const LiquidStakingContent = ({
  asset,
  coinData,
  index,
  totalAssets,
}: {
  asset: AssetData;
  coinData: {data: CoinDescription[]} | undefined;
  index: number;
  totalAssets: number;
}) => {
  const {data: assetMetadata} = useGetAssetMetadata(asset.asset);
  const assetCoin = findCoinData(coinData?.data ?? [], asset.asset);
  const decimals = assetCoin?.decimals ?? assetMetadata?.decimals ?? 0;

  return (
    <React.Fragment>
      <CurrencyValue amount={String(asset.amount)} decimals={decimals} />
      <HashButton
        hash={asset.asset}
        type={
          asset.asset.includes("::") ? HashType.COIN : HashType.FUNGIBLE_ASSET
        }
        img={assetCoin?.logoUrl}
        size="small"
      />
      {index === totalAssets - 2 && " for "}
    </React.Fragment>
  );
};

const liquidStakingAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: LiquidStaking,
  i: number,
) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <span>
          <TxnCopy
            messageKey={
              action.subActionType === "mint"
                ? "txn.action.mint"
                : action.subActionType === "stake"
                  ? "txn.action.stake"
                  : action.subActionType === "unstake"
                    ? "txn.action.unstake"
                    : action.subActionType === "request"
                      ? "txn.action.requestUnstaking"
                      : action.subActionType === "cancel"
                        ? "txn.action.cancelUnstaking"
                        : "txn.action.withdrawUnstaked"
            }
          />
        </span>
        {action.assetData.map((asset, index) => (
          <LiquidStakingContent
            key={`action-${i}-asset-${asset.asset}`}
            asset={asset}
            coinData={coinData}
            index={index}
            totalAssets={action.assetData.length}
          />
        ))}
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const nftMintAction = (action: TokenMint, i: number) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.minted" />
        <HashButton hash={action.token_address} type={HashType.OBJECT} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.inCollection" />
        <HashButton hash={action.collection_address} type={HashType.OBJECT} />
      </Box>
    </Box>
  );
};

const nftBurnAction = (action: TokenBurn, i: number) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.burned" />
        <HashButton hash={action.token_address} type={HashType.OBJECT} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.inCollection" />
        <HashButton hash={action.collection_address} type={HashType.OBJECT} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.from" />
        <HashButton hash={action.previous_owner} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const fungibleAssetBurnAction = (action: FungibleAssetBurn, i: number) => (
  <Box
    key={`action-${i}`}
    sx={{
      marginBottom: 1,
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 1,
      rowGap: 0.5,
      width: "100%",
    }}
  >
    <TxnCopy messageKey="txn.action.burned" />
    <CurrencyValue
      amount={action.amount}
      decimals={action.decimals}
      currencyCode={action.symbol}
    />
    <HashButton
      hash={action.asset}
      type={HashType.FUNGIBLE_ASSET}
      size="small"
    />
  </Box>
);

const objectTransferAction = (action: ObjectTransfer, i: number) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.transferred" />
        <HashButton hash={action.address} type={HashType.OBJECT} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.from" />
        <HashButton hash={action.from} type={HashType.ACCOUNT} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.to" />
        <HashButton hash={action.to} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

function ConfidentialAmountTooltip({children}: {children: React.ReactElement}) {
  const {t} = useTranslation();
  return (
    <StyledTooltip title={t("txn.action.confidentialAmountHidden")}>
      {children}
    </StyledTooltip>
  );
}

const confidentialAssetAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: ConfidentialAssetAction,
  i: number,
) => {
  const actionBoxSx = {
    marginBottom: 1,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 1,
    rowGap: 0.5,
    width: "100%",
  };
  const rowSx = {
    display: "flex",
    alignItems: "center",
    gap: 1,
    width: {xs: "100%", sm: "auto"},
    flexWrap: "wrap",
  };

  switch (action.subAction) {
    case "transfer": {
      const {from, to} = action;
      if (!from || !to) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <ConfidentialAmountTooltip>
              <TxnCopy messageKey="txn.action.confidentiallyTransferred" />
            </ConfidentialAmountTooltip>
            <FungibleAssetChip metadata={action.metadata} coinData={coinData} />
          </Box>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.from" />
            <HashButton hash={from} type={HashType.ACCOUNT} />
          </Box>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.to" />
            <HashButton hash={to} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
    case "deposit": {
      const {addr} = action;
      if (!addr) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.depositedConfidential" />
            {action.amount ? (
              <FungibleAssetAmount
                metadata={action.metadata}
                amount={action.amount}
                coinData={coinData}
              />
            ) : (
              <FungibleAssetChip
                metadata={action.metadata}
                coinData={coinData}
              />
            )}
            <TxnCopy messageKey="txn.action.intoConfidentialStore" />
            <HashButton hash={addr} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
    case "withdraw": {
      const {from, to} = action;
      if (!from || !to) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.withdrewConfidential" />
            {action.amount ? (
              <FungibleAssetAmount
                metadata={action.metadata}
                amount={action.amount}
                coinData={coinData}
              />
            ) : (
              <FungibleAssetChip
                metadata={action.metadata}
                coinData={coinData}
              />
            )}
            <TxnCopy messageKey="txn.action.fromConfidentialStore" />
          </Box>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.from" />
            <HashButton hash={from} type={HashType.ACCOUNT} />
          </Box>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.to" />
            <HashButton hash={to} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
    case "register": {
      const {addr} = action;
      if (!addr) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.registeredConfidential" />
            <FungibleAssetChip metadata={action.metadata} coinData={coinData} />
            <TxnCopy messageKey="txn.action.on" />
            <HashButton hash={addr} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
    case "rollover": {
      const {addr} = action;
      if (!addr) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.rolledOverConfidential" />
            <FungibleAssetChip metadata={action.metadata} coinData={coinData} />
            <TxnCopy messageKey="txn.action.on" />
            <HashButton hash={addr} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
    case "normalize": {
      const {addr} = action;
      if (!addr) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.normalizedConfidential" />
            <FungibleAssetChip metadata={action.metadata} coinData={coinData} />
            <TxnCopy messageKey="txn.action.on" />
            <HashButton hash={addr} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
    case "key_rotation": {
      const {addr} = action;
      if (!addr) {
        return null;
      }
      return (
        <Box key={`action-${i}`} sx={actionBoxSx}>
          <Box sx={rowSx}>
            <TxnCopy messageKey="txn.action.rotatedConfidential" />
            <FungibleAssetChip metadata={action.metadata} coinData={coinData} />
            <TxnCopy messageKey="txn.action.on" />
            <HashButton hash={addr} type={HashType.ACCOUNT} />
          </Box>
        </Box>
      );
    }
  }
};

const fungibleAssetTransferAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: FungibleAssetTransfer,
  i: number,
) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.transferredMoney" />
        <FungibleAssetAmount
          metadata={action.metadata}
          amount={action.amount}
          coinData={coinData}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.from" />
        <HashButton hash={action.from} type={HashType.ACCOUNT} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.to" />
        <HashButton hash={action.to} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const legacyTokenDepositAction = (action: LegacyTokenDeposit, i: number) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.depositNft" />
        <span>
          <IntegerValue value={action.amount} />
        </span>
        <TxnCopy messageKey="txn.action.of" />
        <span>{action.id.token_data_id.name}</span>
        <TxnCopy messageKey="txn.action.nfts" />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.to" />
        <HashButton hash={action.address} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const legacyTokenWithdrawAction = (action: LegacyTokenWithdraw, i: number) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.withdrawNft" />
        <span>
          <IntegerValue value={action.amount} />
        </span>
        <TxnCopy messageKey="txn.action.of" />
        <span>{action.id.token_data_id.name}</span>
        <TxnCopy messageKey="txn.action.nfts" />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.from" />
        <HashButton hash={action.address} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

function parseTokenMintEvent(event: Types.Event): TokenMint | undefined {
  if (
    !event.type.startsWith("0x4::collection::Mint") &&
    !event.type.startsWith("0x4::collection::MintEvent")
  ) {
    return undefined;
  }

  const data: {
    collection: string;
    token: string;
  } = event.data;

  return {
    actionType: "token mint",
    collection_address: data.collection,
    token_address: data.token,
  };
}

function parseTokenBurnEvent(event: Types.Event): TokenBurn | undefined {
  if (
    !event.type.startsWith("0x4::collection::Burn") &&
    !event.type.startsWith("0x4::collection::BurnEvent")
  ) {
    return undefined;
  }

  const data: {
    collection: string;
    token: string;
    previous_owner: string;
  } = event.data;

  return {
    actionType: "token burn",
    collection_address: data.collection,
    token_address: data.token,
    previous_owner: data.previous_owner,
  };
}

function parseLegacyTokenDepositEvent(
  event: Types.Event,
): LegacyTokenDeposit | undefined {
  if (event.type.startsWith("0x3::token::TokenDeposit")) {
    const data: {
      account: string;
      amount: string;
      id: {
        property_version: string;
        token_data_id: {
          creator: string;
          collection: string;
          name: string;
        };
      };
    } = event.data;
    return {
      actionType: "legacy token deposit",
      address: data.account,
      amount: data.amount,
      id: data.id,
    };
  }

  return undefined;
}

function parseLegacyTokenWithdrawEvent(
  event: Types.Event,
): LegacyTokenWithdraw | undefined {
  if (event.type.startsWith("0x3::token::TokenWithdraw")) {
    const data: {
      account: string;
      amount: string;
      id: {
        property_version: string;
        token_data_id: {
          creator: string;
          collection: string;
          name: string;
        };
      };
    } = event.data;
    return {
      actionType: "legacy token withdraw",
      address: data.account,
      amount: data.amount,
      id: data.id,
    };
  }

  return undefined;
}
function parseObjectTransferEvent(
  event: Types.Event,
): ObjectTransfer | undefined {
  if (
    !event.type.startsWith("0x1::object::Transfer") &&
    !event.type.startsWith("0x1::object::TransferEvent")
  ) {
    return undefined;
  }

  const data: {
    from: string;
    to: string;
    object: string;
  } = event.data;

  return {
    actionType: "object transfer",
    from: data.from,
    to: data.to,
    address: data.object,
  };
}

function parseThalaSwapV1Event(event: Types.Event): Swap | undefined {
  if (
    !(
      event.type.startsWith(
        "0x48271d39d0b05bd6efca2278f22277d6fcc375504f9839fd73f74ace240861af::weighted_pool::SwapEvent",
      ) ||
      event.type.startsWith(
        "0x48271d39d0b05bd6efca2278f22277d6fcc375504f9839fd73f74ace240861af::stable_pool::SwapEvent",
      )
    )
  ) {
    return undefined;
  }

  const typeArgsMatch = event.type.match(/<(.+)>/);
  const typeArgs = typeArgsMatch
    ? typeArgsMatch[1].split(",").map((arg) => arg.trim())
    : [];
  const data: {
    amount_in: string;
    amount_out: string;
    idx_in: string;
    idx_out: string;
  } = event.data;
  const amountIn = Number(data.amount_in);
  const amountOut = Number(data.amount_out);
  const assetIn = typeArgs[Number(data.idx_in)];
  const assetOut = typeArgs[Number(data.idx_out)];

  return {
    actionType: "swap",
    dex: "0x48271d39d0b05bd6efca2278f22277d6fcc375504f9839fd73f74ace240861af",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseThalaSwapV2Event(event: Types.Event): Swap | undefined {
  if (
    event.type !==
    "0x7730cd28ee1cdc9e999336cbc430f99e7c44397c0aa77516f6f23a78559bb5::pool::SwapEvent"
  ) {
    return undefined;
  }

  const data: {
    amount_in: string;
    amount_out: string;
    idx_in: string;
    idx_out: string;
    metadata: {inner: string}[];
  } = event.data;
  const amountIn = Number(data.amount_in);
  const amountOut = Number(data.amount_out);
  const assetIn = data.metadata[Number(data.idx_in)].inner;
  const assetOut = data.metadata[Number(data.idx_out)].inner;

  return {
    actionType: "swap",
    dex: "0x007730cd28ee1cdc9e999336cbc430f99e7c44397c0aa77516f6f23a78559bb5",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseThalaCLEvent(
  event: Types.Event,
): Swap | AddLiquidity | RemoveLiquidity | undefined {
  const dex =
    "0x075b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920";
  const eventTypeToAction: Record<
    string,
    "swap" | "add liquidity" | "remove liquidity"
  > = {
    "0x75b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920::pool::SwapEvent":
      "swap",
    "0x75b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920::pool::IncreaseLiquidityEvent":
      "add liquidity",
    "0x75b4890de3e312d9425408c43d9a9752b64ab3562a30e89a55bdc568c645920::pool::RemoveLiquidityEvent":
      "remove liquidity",
  };

  const actionType = eventTypeToAction[event.type];
  if (!actionType) return undefined;

  if (actionType === "swap") {
    const data: {
      amount_in: string;
      amount_out: string;
      metadata_0: {inner: string};
      metadata_1: {inner: string};
      zero_for_one: boolean;
    } = event.data;
    const amountIn = Number(data.amount_in);
    const amountOut = Number(data.amount_out);
    const [assetIn, assetOut] = data.zero_for_one
      ? [data.metadata_0.inner, data.metadata_1.inner]
      : [data.metadata_1.inner, data.metadata_0.inner];

    return {
      actionType: "swap",
      dex,
      amountIn,
      amountOut,
      assetIn,
      assetOut,
    };
  }

  // processing liquidity events
  const data: {
    amount_0: string;
    amount_1: string;
    metadata_0: {inner: string};
    metadata_1: {inner: string};
  } = event.data;

  const assetData: AssetData[] = [
    {asset: data.metadata_0.inner, amount: Number(data.amount_0)},
    {asset: data.metadata_1.inner, amount: Number(data.amount_1)},
  ];

  return {
    actionType,
    dex,
    assetData,
  };
}

function parseLiquidswapV0Event(
  event: Types.Event,
  dex:
    | "0x190d44266241744264b964a37b8f09863167a12d3e70cda39376cfb4e3561e12"
    | "0x163df34fccbf003ce219d3f1d9e70d140b60622cb9dd47599c25fb2f797ba6e",
): Swap | undefined {
  if (!event.type.startsWith(`${dex}::liquidity_pool::SwapEvent`)) {
    return undefined;
  }

  const typeArgsMatch = event.type.match(/<(.+)>/);
  const typeArgs = typeArgsMatch
    ? typeArgsMatch[1].split(",").map((arg) => arg.trim())
    : [];

  const data: {
    x_in: string;
    x_out: string;
    y_in: string;
    y_out: string;
  } = event.data;

  const [amountInRaw, amountOutRaw, assetIn, assetOut] =
    data.x_in === "0"
      ? [data.y_in, data.x_out, typeArgs[1], typeArgs[0]]
      : [data.x_in, data.y_out, typeArgs[0], typeArgs[1]];

  const amountIn = Number(amountInRaw);
  const amountOut = Number(amountOutRaw);

  return {
    actionType: "swap",
    dex,
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseBasicSwapEvent(
  event: Types.Event,
  dex:
    | "0xc7efb4076dbe143cbcd98cfaaa929ecfc8f299203dfff63b95ccb6bfe19850fa"
    | "0x31a6675cbe84365bf2b0cbce617ece6c47023ef70826533bde5203d32171dc3c"
    | "0x16fe2df00ea7dde4a63409201f7f4e536bde7bb7335526a35d05111e68aa322c",
): Swap | undefined {
  if (
    !event.type.startsWith(`${dex}::swap::SwapEvent`) &&
    !event.type.startsWith(
      "0x16fe2df00ea7dde4a63409201f7f4e536bde7bb7335526a35d05111e68aa322c::AnimeSwapPoolV1::SwapEvent",
    )
  ) {
    return undefined;
  }

  const typeArgsMatch = event.type.match(/<(.+)>/);
  const typeArgs = typeArgsMatch
    ? typeArgsMatch[1].split(",").map((arg) => arg.trim())
    : [];

  const data: {
    amount_x_in: string;
    amount_y_in: string;
    amount_x_out: string;
    amount_y_out: string;
  } = event.data;

  const [amountInRaw, amountOutRaw, assetIn, assetOut] =
    data.amount_x_in === "0"
      ? [data.amount_y_in, data.amount_x_out, typeArgs[1], typeArgs[0]]
      : [data.amount_x_in, data.amount_y_out, typeArgs[0], typeArgs[1]];

  const amountIn = Number(amountInRaw);
  const amountOut = Number(amountOutRaw);

  return {
    actionType: "swap",
    dex,
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseOrbicSwapEvent(event: Types.Event): Swap | undefined {
  if (
    event.type !==
    "0xc7ea756470f72ae761b7986e4ed6fd409aad183b1b2d3d2f674d979852f45c4b::piece_swap::SwapEvent"
  ) {
    return undefined;
  }

  const data: {
    x_in: string;
    y_out: string;
    x: {
      account_address: string;
      module_name: string;
      struct_name: string;
    };
    y: {
      account_address: string;
      module_name: string;
      struct_name: string;
    };
  } = event.data;

  const assetIn = convertCoinInfoToCoinType(data.x);
  const assetOut = convertCoinInfoToCoinType(data.y);

  const amountIn = Number(data.x_in);
  const amountOut = Number(data.y_out);

  return {
    actionType: "swap",
    dex: "0xc7ea756470f72ae761b7986e4ed6fd409aad183b1b2d3d2f674d979852f45c4b",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseAuxEvent(event: Types.Event): Swap | undefined {
  if (
    event.type !==
    "0xbd35135844473187163ca197ca93b2ab014370587bb0ed3befff9e902d6bb541::amm::SwapEvent"
  ) {
    return undefined;
  }

  const data: {
    in_au: string;
    in_coin_type: string;
    out_au: string;
    out_coin_type: string;
  } = event.data;

  const amountIn = Number(data.in_au);
  const amountOut = Number(data.out_au);
  const assetIn = data.in_coin_type;
  const assetOut = data.out_coin_type;

  return {
    actionType: "swap",
    dex: "0xbd35135844473187163ca197ca93b2ab014370587bb0ed3befff9e902d6bb541",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseCellanaEvent(event: Types.Event): Swap | undefined {
  if (
    event.type !==
    "0x4bf51972879e3b95c4781a5cdcb9e1ee24ef483e7d22f2d903626f126df62bd1::liquidity_pool::SwapEvent"
  ) {
    return undefined;
  }

  const data: {
    amount_in: string;
    amount_out: string;
    from_token: string;
    to_token: string;
    pool: string;
  } = event.data;

  const amountIn = Number(data.amount_in);
  const amountOut = Number(data.amount_out);
  const assetIn = data.from_token;
  const assetOut = data.to_token;

  return {
    actionType: "swap",
    dex: "0x4bf51972879e3b95c4781a5cdcb9e1ee24ef483e7d22f2d903626f126df62bd1",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseThetisSwapEvent(event: Types.Event): Swap | undefined {
  if (
    event.type !==
    "0xc727553dd5019c4887581f0a89dca9c8ea400116d70e9da7164897812c6646e::pool_event::Swap"
  ) {
    return undefined;
  }

  const data: {
    amount_in: string;
    amount_out: string;
    token_in: string;
    token_out: string;
  } = event.data;

  const amountIn = Number(data.amount_in);
  const amountOut = Number(data.amount_out);
  const assetIn = data.token_in;
  const assetOut = data.token_out;

  return {
    actionType: "swap",
    dex: "0xc727553dd5019c4887581f0a89dca9c8ea400116d70e9da7164897812c6646e",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseCetusSwapEvent(event: Types.Event): Swap | undefined {
  if (
    event.type !==
    "0xec42a352cc65eca17a9fa85d0fc602295897ed6b8b8af6a6c79ef490eb8f9eba::amm_swap::SwapEvent"
  ) {
    return undefined;
  }

  const data: {
    a_in: string;
    a_out: string;
    b_in: string;
    b_out: string;
    coin_a_info: {
      account_address: string;
      module_name: string;
      struct_name: string;
    };
    coin_b_info: {
      account_address: string;
      module_name: string;
      struct_name: string;
    };
  } = event.data;

  const coinA = convertCoinInfoToCoinType(data.coin_a_info);
  const coinB = convertCoinInfoToCoinType(data.coin_b_info);

  const [amountInRaw, amountOutRaw, assetIn, assetOut] =
    data.a_in === "0"
      ? [data.b_in, data.a_out, coinB, coinA]
      : [data.a_in, data.b_out, coinA, coinB];

  const amountIn = Number(amountInRaw);
  const amountOut = Number(amountOutRaw);

  return {
    actionType: "swap",
    dex: "0xec42a352cc65eca17a9fa85d0fc602295897ed6b8b8af6a6c79ef490eb8f9eba",
    amountIn,
    amountOut,
    assetIn,
    assetOut,
  };
}

function parseHyperionEvent(
  event: Types.Event,
): Swap | AddLiquidity | RemoveLiquidity | ClaimFeesAndRewards | undefined {
  const dex =
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c";
  const eventTypeToAction: Record<
    string,
    | "swap"
    | "add liquidity"
    | "remove liquidity"
    | "claim rewards"
    | "claim fees"
  > = {
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::SwapEvent":
      "swap",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::SwapEventV2":
      "swap",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::SwapEventV3":
      "swap",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::AddLiquidityEvent":
      "add liquidity",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::AddLiquidityEventV2":
      "add liquidity",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::AddLiquidityEventV3":
      "add liquidity",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::RemoveLiquidityEvent":
      "remove liquidity",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::RemoveLiquidityEventV2":
      "remove liquidity",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::RemoveLiquidityEventV3":
      "remove liquidity",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::rewarder::ClaimRewardsEvent":
      "claim rewards",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::ClaimFeesEvent":
      "claim fees",
    "0x8b4a2c4bb53857c718a04c020b98f8c2e1f99a68b0f57389a8bf5434cd22e05c::pool_v3::ClaimFeesEventV2":
      "claim fees",
  };

  const actionType = eventTypeToAction[event.type];
  if (!actionType) return undefined;
  // processing swap events
  if (actionType === "swap") {
    const data: {
      amount_in: string;
      amount_out: string;
      from_token: {inner: string};
      to_token: {inner: string};
      protocol_fee_amount: string;
    } = event.data;

    const amountIn = Number(data.amount_in) + Number(data.protocol_fee_amount);
    const amountOut = Number(data.amount_out);
    const assetIn = data.from_token.inner;
    const assetOut = data.to_token.inner;

    return {
      actionType,
      dex,
      amountIn,
      amountOut,
      assetIn,
      assetOut,
    };
  }
  if (actionType === "claim fees") {
    const data: {
      amount: string;
      token: {inner: string};
    } = event.data;

    const amount = Number(data.amount);
    if (amount === 0) return undefined;

    const assetData: AssetData[] = [{asset: data.token.inner, amount: amount}];

    return {
      actionType,
      dex,
      assetData,
    };
  }

  if (actionType === "claim rewards") {
    const data: {
      amount: string;
      reward_fa: {inner: string};
    } = event.data;

    const amount = Number(data.amount);
    if (amount === 0) return undefined;

    const assetData: AssetData[] = [
      {asset: data.reward_fa.inner, amount: amount},
    ];

    return {
      actionType,
      dex,
      assetData,
    };
  }

  // processing liquidity events
  const data: {
    amount_a: string;
    amount_b: string;
    token_a: {inner: string};
    token_b: {inner: string};
  } = event.data;

  const assetData: AssetData[] = [
    {asset: data.token_a.inner, amount: Number(data.amount_a)},
    {asset: data.token_b.inner, amount: Number(data.amount_b)},
  ];

  return {
    actionType,
    dex,
    assetData,
  };
}

function parseTappEvent(
  event: Types.Event,
): Swap | AddLiquidity | RemoveLiquidity | undefined {
  const dex =
    "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a";
  const eventTypeToAction: Record<
    string,
    "swap" | "add liquidity" | "remove liquidity"
  > = {
    "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a::router::Swapped":
      "swap",
    "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a::router::LiquidityAdded":
      "add liquidity",
    "0x487e905f899ccb6d46fdaec56ba1e0c4cf119862a16c409904b8c78fab1f5e8a::router::LiquidityRemoved":
      "remove liquidity",
  };

  const actionType = eventTypeToAction[event.type];
  if (!actionType) return undefined;
  // processing swap events
  if (actionType === "swap") {
    const data: {
      amount_in: string;
      amount_out: string;
      assets: string[];
      asset_in_index: string;
      asset_out_index: string;
    } = event.data;

    const amountIn = Number(data.amount_in);
    const amountOut = Number(data.amount_out);
    const assetIn = data.assets[Number(data.asset_in_index)];
    const assetOut = data.assets[Number(data.asset_out_index)];

    return {
      actionType,
      dex,
      amountIn,
      amountOut,
      assetIn,
      assetOut,
    };
  }

  // processing liquidity events
  const data: {
    assets: string[];
    amounts: number[];
  } = event.data;

  const assetData: AssetData[] = data.assets.map((asset, idx) => ({
    asset,
    amount: data.amounts[idx],
  }));

  return {
    actionType,
    dex,
    assetData,
  };
}

function parseEarniumEvent(event: Types.Event): Swap | undefined {
  const dex =
    "0x12169b6e1bf75ab1a2b2d987d20f8dd4c191e5dbc2066cb7e9af40b1fa7fb659";
  const eventTypeToAction: Record<string, "swap"> = {
    "0x12169b6e1bf75ab1a2b2d987d20f8dd4c191e5dbc2066cb7e9af40b1fa7fb659::liquidity_pool::SwapEvent":
      "swap",
  };

  const actionType = eventTypeToAction[event.type];
  if (!actionType) return undefined;
  // processing swap events
  if (actionType === "swap") {
    const data: {
      amount_in: string;
      amount_out: string;
      from_token: {inner: string};
      to_token: {inner: string};
    } = event.data;

    const amountIn = Number(data.amount_in);
    const amountOut = Number(data.amount_out);
    const assetIn = data.from_token.inner;
    const assetOut = data.to_token.inner;

    return {
      actionType,
      dex,
      amountIn,
      amountOut,
      assetIn,
      assetOut,
    };
  }
}

function parseEconiaEvent(
  event: Types.Event,
  state: EconiaState,
  ready: boolean,
): Swap | undefined {
  if (!event.type.startsWith(ECONIA_CONTRACT)) {
    return undefined;
  }

  if (event.type === `${ECONIA_CONTRACT}::market::PlaceSwapOrderEvent`) {
    state.orderID = event.data.order_id as string;
    state.placeSwapOrder = event;
  } else if (event.type === `${ECONIA_CONTRACT}::user::CancelOrderEvent`) {
    state.hasCancelOrder = true;
  } else if (event.type === `${ECONIA_CONTRACT}::user::FillEvent`) {
    state.fills.push(event);
  }

  if (!(state.placeSwapOrder && state.hasCancelOrder && ready))
    return undefined;
  const placeOrder: {
    order_id: string;
    // if true, sell base, otherwise buy base
    direction: boolean;
    market_id: string;
    max_base: string;
    max_quote: string;
  } = state.placeSwapOrder.data;
  const fills: {
    market_id: string;
    size: string;
    price: string;
    taker_quote_fees_paid: string;
  }[] = state.fills.map((fill) => fill.data);

  const baseMarket = ECONIA_MARKETS.find(
    (market) => market.market_id === Number(placeOrder.market_id),
  );
  const quoteMarket = ECONIA_MARKETS.find(
    (market) => market.market_id === Number(placeOrder.market_id),
  );
  if (!baseMarket || !quoteMarket) return undefined;
  const baseAsset = `${baseMarket.base_account_address}::${baseMarket.base_module_name}::${baseMarket.base_struct_name}`;
  const quoteAsset = `${quoteMarket.quote_account_address}::${quoteMarket.quote_module_name}::${quoteMarket.quote_struct_name}`;
  if (placeOrder.direction) {
    // sell base asset
    const soldBase = fills.reduce(
      (sum, fill) => sum + BigInt(fill.size) * BigInt(baseMarket.lot_size),
      0n,
    );
    const boughtQuote = fills.reduce(
      (sum, fill) =>
        sum +
        (BigInt(fill.size) *
          BigInt(fill.price) *
          BigInt(quoteMarket.tick_size) -
          BigInt(fill.taker_quote_fees_paid)),
      0n,
    );
    // const remainedBase = BigInt(placeOrder.max_base) - soldBase;
    const amountIn = Number(soldBase);
    const amountOut = Number(boughtQuote);
    return {
      actionType: "swap",
      dex: ECONIA_CONTRACT,
      amountIn,
      amountOut,
      assetIn: baseAsset,
      assetOut: quoteAsset,
    };
  } else {
    // buy base asset
    const boughtBase = fills.reduce(
      (sum, fill) => sum + BigInt(fill.size) * BigInt(baseMarket.lot_size),
      0n,
    );
    const soldQuote = fills.reduce(
      (sum, fill) =>
        sum +
        (BigInt(fill.size) *
          BigInt(fill.price) *
          BigInt(quoteMarket.tick_size) +
          BigInt(fill.taker_quote_fees_paid)),
      0n,
    );
    // const remainedQuote = BigInt(placeOrder.max_quote) - soldQuote;
    const amountIn = Number(soldQuote);
    const amountOut = Number(boughtBase);
    return {
      actionType: "swap",
      dex: ECONIA_CONTRACT,
      amountIn,
      amountOut,
      assetIn: quoteAsset,
      assetOut: baseAsset,
    };
  }
}

function parseAmisLSDEvent(event: Types.Event): LiquidStaking | undefined {
  const dex =
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a";
  const actionType = "liquid staking";
  const aptos_coin = "0x1::aptos_coin::AptosCoin";
  const liquid_aptos =
    "0xa259be733b6a759909f92815927fa213904df6540519568692caf0b068fe8e62";
  const staked_liquid_aptos =
    "0xb614bfdf9edc39b330bbf9c3c5bcd0473eee2f6d4e21748629cc367869ece627";
  const assetData: AssetData[] = [];
  const eventTypeToAction: Record<
    string,
    "mint" | "stake" | "unstake" | "request" | "withdraw" | "cancel"
  > = {
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a::router::MintEvent":
      "mint", // sometimes Amis will not Mint if have unstaking reserve frpm treasury. no way to track that right now.
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a::router::StakeEvent":
      "stake",
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a::router::UnstakeEvent":
      "unstake",
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a::router::WithdrawalRequestEvent":
      "request",
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a::router::WithdrawalCancelEvent":
      "cancel",
    "0x111ae3e5bc816a5e63c2da97d0aa3886519e0cd5e4b046659fa35796bd11542a::router::WithdrawEvent":
      "withdraw",
  };

  const subActionType = eventTypeToAction[event.type];
  if (!subActionType) return undefined;
  // processing swap events
  if (subActionType === "mint") {
    const data: {
      apt: string;
      amapt: string;
    } = event.data;
    // Minted {1} for {2}
    assetData.push({asset: liquid_aptos, amount: Number(data.amapt)});
    assetData.push({asset: aptos_coin, amount: Number(data.apt)});
  } else if (subActionType === "stake") {
    const data: {
      amapt: string;
      stapt: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.amapt)});
    assetData.push({asset: staked_liquid_aptos, amount: Number(data.stapt)});
  } else if (subActionType === "unstake") {
    const data: {
      amapt: string;
      stapt: string;
    } = event.data;

    assetData.push({asset: staked_liquid_aptos, amount: Number(data.stapt)});
    assetData.push({asset: liquid_aptos, amount: Number(data.amapt)});
  } else if (subActionType === "request") {
    const data: {
      amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.amount)});
  } else if (subActionType === "withdraw") {
    const data: {
      amount: string;
    } = event.data;

    assetData.push({asset: aptos_coin, amount: Number(data.amount)});
  } else if (subActionType === "cancel") {
    const data: {
      amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.amount)});
  }

  return {
    actionType,
    subActionType,
    dex,
    assetData,
  };
}

function parseTruFiLSDEvent(event: Types.Event): LiquidStaking | undefined {
  const dex =
    "0x6f8ca77dd0a4c65362f475adb1c26ae921b1d75aa6b70e53d0e340efd7d8bc80";
  const actionType = "liquid staking";
  const aptos_coin = "0x1::aptos_coin::AptosCoin";
  const liquid_aptos =
    "0xaef6a8c3182e076db72d64324617114cacf9a52f28325edc10b483f7f05da0e7";
  const assetData: AssetData[] = [];
  const eventTypeToAction: Record<
    string,
    "mint" | "stake" | "unstake" | "request" | "withdraw" | "cancel"
  > = {
    "0x6f8ca77dd0a4c65362f475adb1c26ae921b1d75aa6b70e53d0e340efd7d8bc80::staker::DepositedEvent":
      "mint",
    "0x6f8ca77dd0a4c65362f475adb1c26ae921b1d75aa6b70e53d0e340efd7d8bc80::staker::UnlockedEvent":
      "request",
    "0x6f8ca77dd0a4c65362f475adb1c26ae921b1d75aa6b70e53d0e340efd7d8bc80::staker::WithdrawalClaimedEvent":
      "withdraw",
  };

  const subActionType = eventTypeToAction[event.type];
  if (!subActionType) return undefined;
  // processing swap events
  if (subActionType === "mint") {
    const data: {
      amount: string;
      shares_minted: string;
    } = event.data;

    // Minted {1} for {2}
    assetData.push({asset: liquid_aptos, amount: Number(data.shares_minted)});
    assetData.push({asset: aptos_coin, amount: Number(data.amount)});
  } else if (subActionType === "request") {
    const data: {
      shares_burned: string;
      amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.shares_burned)});
    assetData.push({asset: aptos_coin, amount: Number(data.amount)});
  } else if (subActionType === "withdraw") {
    const data: {
      amount: string;
    } = event.data;

    assetData.push({asset: aptos_coin, amount: Number(data.amount)});
  }

  return {
    actionType,
    subActionType,
    dex,
    assetData,
  };
}

function parseThalaLSDEvent(event: Types.Event): LiquidStaking | undefined {
  const dex =
    "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6";
  const actionType = "liquid staking";
  const aptos_coin = "0x1::aptos_coin::AptosCoin";
  const liquid_aptos =
    "0xa0d9d647c5737a5aed08d2cfeb39c31cf901d44bc4aa024eaa7e5e68b804e011";
  const staked_liquid_aptos =
    "0x0a9ce1bddf93b074697ec5e483bc5050bc64cff2acd31e1ccfd8ac8cae5e4abe";
  const assetData: AssetData[] = [];
  const eventTypeToAction: Record<
    string,
    "mint" | "stake" | "unstake" | "request" | "withdraw" | "cancel"
  > = {
    "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6::staking::StakeAPTEvent":
      "mint",
    "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6::staking::StakeThalaAPTEvent":
      "stake",
    "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6::staking::UnstakeThalaAPTEvent":
      "unstake",
    "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6::staking::RequestUnstakeAPTEvent":
      "request",
    "0xfaf4e633ae9eb31366c9ca24214231760926576c7b625313b3688b5e900731f6::staking::CompleteUnstakeAPTEvent":
      "withdraw",
  };

  const subActionType = eventTypeToAction[event.type];
  if (!subActionType) return undefined;
  // processing swap events
  if (subActionType === "mint") {
    const data: {
      staked_APT: string;
      minted_thAPT: string;
    } = event.data;

    // Minted {1} for {2}
    assetData.push({asset: liquid_aptos, amount: Number(data.minted_thAPT)});
    assetData.push({asset: aptos_coin, amount: Number(data.staked_APT)});
  } else if (subActionType === "stake") {
    const data: {
      thAPT_staked: string;
      sthAPT_minted: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.thAPT_staked)});
    assetData.push({
      asset: staked_liquid_aptos,
      amount: Number(data.sthAPT_minted),
    });
  } else if (subActionType === "unstake") {
    const data: {
      sthAPT_burnt: string;
      thAPT_unstaked: string;
    } = event.data;

    assetData.push({
      asset: staked_liquid_aptos,
      amount: Number(data.sthAPT_burnt),
    });
    assetData.push({asset: liquid_aptos, amount: Number(data.thAPT_unstaked)});
  } else if (subActionType === "request") {
    const data: {
      request_amount: string;
      actual_amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.request_amount)});
    assetData.push({asset: aptos_coin, amount: Number(data.actual_amount)});
  } else if (subActionType === "withdraw") {
    const data: {
      unstaked_amount: string;
    } = event.data;

    assetData.push({asset: aptos_coin, amount: Number(data.unstaked_amount)});
  }

  return {
    actionType,
    subActionType,
    dex,
    assetData,
  };
}

function parseKofiLSDEvent(event: Types.Event): LiquidStaking | undefined {
  const dex =
    "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f";
  const actionType = "liquid staking";
  const aptos_coin = "0x1::aptos_coin::AptosCoin";
  const liquid_aptos =
    "0x821c94e69bc7ca058c913b7b5e6b0a5c9fd1523d58723a966fb8c1f5ea888105";
  const staked_liquid_aptos =
    "0x42556039b88593e768c97ab1a3ab0c6a17230825769304482dff8fdebe4c002b";
  const assetData: AssetData[] = [];
  const eventTypeToAction: Record<
    string,
    "mint" | "stake" | "unstake" | "request" | "withdraw" | "cancel"
  > = {
    "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f::minting_manager::MintEvent":
      "mint", // sometimes Amis will not Mint if have unstaking reserve frpm treasury. no way to track that right now.
    "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f::staking_manager::StakeEvent":
      "stake",
    "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f::staking_manager::UnstakeEvent":
      "unstake",
    "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f::withdrawal_manager::WithdrawalRequestEvent":
      "request",
    "0x2cc52445acc4c5e5817a0ac475976fbef966fedb6e30e7db792e10619c76181f::withdrawal_manager::WithdrawalFinalizedEvent":
      "withdraw",
  };

  const subActionType = eventTypeToAction[event.type];
  if (!subActionType) return undefined;
  // processing swap events
  if (subActionType === "mint") {
    const data: {
      amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.amount)});
  } else if (subActionType === "stake") {
    const data: {
      kapt_amount: string;
      stkapt_amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.kapt_amount)});
    assetData.push({
      asset: staked_liquid_aptos,
      amount: Number(data.stkapt_amount),
    });
  } else if (subActionType === "unstake") {
    const data: {
      kapt_amount: string;
      stkapt_amount: string;
    } = event.data;

    assetData.push({
      asset: staked_liquid_aptos,
      amount: Number(data.stkapt_amount),
    });
    assetData.push({asset: liquid_aptos, amount: Number(data.kapt_amount)});
  } else if (subActionType === "request") {
    const data: {
      kapt_amount: string;
      apt_amount: string;
    } = event.data;

    assetData.push({asset: liquid_aptos, amount: Number(data.kapt_amount)});
    assetData.push({asset: aptos_coin, amount: Number(data.apt_amount)});
  } else if (subActionType === "withdraw") {
    const data: {
      apt_amount: string;
    } = event.data;

    assetData.push({asset: aptos_coin, amount: Number(data.apt_amount)});
  }

  return {
    actionType,
    subActionType,
    dex,
    assetData,
  };
}

function convertCoinInfoToCoinType(coinInfo: {
  account_address: string;
  module_name: string;
  struct_name: string;
}): string {
  return `${coinInfo.account_address}::${hexToUtf8(coinInfo.module_name)}::${hexToUtf8(coinInfo.struct_name)}`;
}

function hexToUtf8(hexWith0x: string): string {
  return TEXT_DECODER.decode(Hex.fromHexString(hexWith0x).toUint8Array());
}

const cctpBridgeOutAction = (
  transactionHash: string,
  networkName: NetworkName,
  coinData: {data: CoinDescription[]} | undefined,
  action: CctpBridgeOut,
  i: number,
) => {
  const recipient = formatCctpRecipient(
    action.destination_domain,
    action.mint_recipient,
  );
  const scanUrl = buildCctpScanUrl(networkName, transactionHash);
  const assetData: AssetData[] = [
    {asset: action.burn_token, amount: action.amount},
  ];

  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.bridgedOut" />
        {assetData.map((asset, index) => (
          <LiquidityAssetContent
            key={`action-${i}-asset-${asset.asset}`}
            asset={asset}
            coinData={coinData}
            index={index}
            totalAssets={assetData.length}
          />
        ))}
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.to" />
        <CctpRecipientDisplay recipient={recipient} />
        <TxnCopy
          messageKey="txn.action.onChain"
          vars={{chain: recipient.chainName}}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        {scanUrl ? (
          <span>
            <CctpScanLink href={scanUrl} />
          </span>
        ) : null}
      </Box>
    </Box>
  );
};

const cctpBridgeInAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: CctpBridgeIn,
  i: number,
) => {
  const recipient = formatAptosCctpRecipient(action.mint_recipient);
  const sourceRecipient =
    action.source_domain !== undefined && action.source_sender !== undefined
      ? formatCctpRecipient(action.source_domain, action.source_sender)
      : undefined;
  const assetData: AssetData[] = [
    {asset: action.mint_token, amount: action.amount},
  ];

  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.bridgedIn" />
        {assetData.map((asset, index) => (
          <LiquidityAssetContent
            key={`action-${i}-asset-${asset.asset}`}
            asset={asset}
            coinData={coinData}
            index={index}
            totalAssets={assetData.length}
          />
        ))}
        <TxnCopy messageKey="txn.action.viaCctp" />
      </Box>
      {sourceRecipient ? (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            width: {xs: "100%", sm: "auto"},
            flexWrap: "wrap",
          }}
        >
          <TxnCopy messageKey="txn.action.from" />
          <CctpRecipientDisplay recipient={sourceRecipient} />
          <TxnCopy
            messageKey="txn.action.onChain"
            vars={{chain: sourceRecipient.chainName}}
          />
        </Box>
      ) : null}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.to" />
        <CctpRecipientDisplay recipient={recipient} />
      </Box>
    </Box>
  );
};

// ---------------------------------------------------------------------------
// Decibel Perps
// ---------------------------------------------------------------------------

function parseDecibelOrderEvent(
  event: Types.Event,
): DecibelPerpOrder | undefined {
  if (event.type !== `${DECIBEL_CONTRACT}::market_types::OrderEvent`) {
    return undefined;
  }

  const data: {
    is_bid: boolean;
    market: string;
    orig_size: string;
    price: string;
    status: {__variant__: string};
    time_in_force: {__variant__: string};
  } = event.data;

  const statusVariant = data.status?.__variant__ ?? "";
  const isCancelled =
    statusVariant === "CANCELLED" || statusVariant === "CANCELED";

  const tif = data.time_in_force?.__variant__ ?? "";
  const isMarket = tif === "IOC" || tif === "FOK";

  return {
    actionType: "perp order",
    dex: DECIBEL_CONTRACT,
    orderType: isCancelled ? "cancel" : isMarket ? "market" : "limit",
    side: data.is_bid ? "buy" : "sell",
    market: data.market,
    size: data.orig_size,
    price: isCancelled || isMarket ? undefined : data.price,
  };
}

export function parseDecibelPerpFromPayload(
  transaction: Types.Transaction,
): DecibelPerpOrder | DecibelPerpDeposit | DecibelPerpWithdraw | undefined {
  if (!("success" in transaction) || !transaction.success) {
    return undefined;
  }

  const payload = extractEntryFunctionPayload(transaction);
  if (!payload) return undefined;
  const fn = payload.function;
  const args = payload.arguments;

  if (!fn.startsWith(`${DECIBEL_CONTRACT}::dex_accounts_entry::`)) {
    return undefined;
  }

  const fnName = fn.split("::").pop() ?? "";

  // NOTE: The Aptos API strips the `&signer` argument from entry function
  // payloads, so all arg indices are offset by -1 from the Move function
  // signature.

  // deposit_to_subaccount_at(owner, subaccount, metadata, amount)
  // API args: [subaccount(0), metadata(1), amount(2)]
  if (fnName === "deposit_to_subaccount_at") {
    if (args.length < 3) return undefined;
    return {
      actionType: "perp deposit",
      dex: DECIBEL_CONTRACT,
      subaccount: String(args[0]),
      asset: extractObjectInner(args[1]),
      amount: String(args[2]),
    };
  }

  // deposit_to_isolated_position_collateral(owner, subaccount, market, metadata, amount)
  // API args: [subaccount(0), market(1), metadata(2), amount(3)]
  if (fnName === "deposit_to_isolated_position_collateral") {
    if (args.length < 4) return undefined;
    return {
      actionType: "perp deposit",
      dex: DECIBEL_CONTRACT,
      subaccount: extractObjectInner(args[0]),
      asset: extractObjectInner(args[2]),
      amount: String(args[3]),
    };
  }

  // withdraw_from_subaccount(owner, subaccount, metadata, amount)
  // withdraw_from_cross_collateral(owner, subaccount, metadata, amount)
  // withdraw_from_non_collateral(owner, subaccount, metadata, amount)
  // API args: [subaccount(0), metadata(1), amount(2)]
  if (
    fnName === "withdraw_from_subaccount" ||
    fnName === "withdraw_from_cross_collateral" ||
    fnName === "withdraw_from_non_collateral"
  ) {
    if (args.length < 3) return undefined;
    return {
      actionType: "perp withdraw",
      dex: DECIBEL_CONTRACT,
      subaccount: extractObjectInner(args[0]),
      asset: extractObjectInner(args[1]),
      amount: String(args[2]),
    };
  }

  // withdraw_from_isolated_position_collateral(owner, subaccount, market, metadata, amount)
  // API args: [subaccount(0), market(1), metadata(2), amount(3)]
  if (fnName === "withdraw_from_isolated_position_collateral") {
    if (args.length < 4) return undefined;
    return {
      actionType: "perp withdraw",
      dex: DECIBEL_CONTRACT,
      subaccount: extractObjectInner(args[0]),
      asset: extractObjectInner(args[2]),
      amount: String(args[3]),
    };
  }

  // place_bulk_orders_to_subaccount(auth, subaccount, market, ...)
  // place_bulk_orders_to_subaccount_with_repricing(...same..., max_collapse_size)
  // API args: [subaccount(0), market(1), ...]
  if (
    fnName === "place_bulk_orders_to_subaccount" ||
    fnName === "place_bulk_orders_to_subaccount_with_repricing"
  ) {
    if (args.length < 2) return undefined;
    return {
      actionType: "perp order",
      dex: DECIBEL_CONTRACT,
      orderType: "bulk",
      side: undefined,
      market: extractObjectInner(args[1]),
      size: undefined,
      price: undefined,
    };
  }

  // place_twap_order_to_subaccount(auth, subaccount, market, size, is_buy, ...)
  // API args: [subaccount(0), market(1), size(2), is_buy(3), ...]
  if (
    fnName === "place_twap_order_to_subaccount" ||
    fnName === "place_twap_order_to_subaccount_v2"
  ) {
    if (args.length < 4) return undefined;
    return {
      actionType: "perp order",
      dex: DECIBEL_CONTRACT,
      orderType: "twap",
      side: args[3] === true || args[3] === "true" ? "buy" : "sell",
      market: extractObjectInner(args[1]),
      size: String(args[2]),
      price: undefined,
    };
  }

  // cancel_order_to_subaccount(auth, subaccount, order_id, market)
  // cancel_client_order_to_subaccount(auth, subaccount, client_order_id, market)
  // API args: [subaccount(0), order_id(1), market(2)]
  if (
    fnName === "cancel_order_to_subaccount" ||
    fnName === "cancel_client_order_to_subaccount"
  ) {
    if (args.length < 3) return undefined;
    return {
      actionType: "perp order",
      dex: DECIBEL_CONTRACT,
      orderType: "cancel",
      side: undefined,
      market: extractObjectInner(args[2]),
      size: undefined,
      price: undefined,
    };
  }

  // cancel_bulk_order_to_subaccount(auth, subaccount, market)
  // cancel_twap_orders_to_subaccount(auth, subaccount, market, order_id)
  // cancel_tp_sl_order_for_position(auth, subaccount, market, order_id)
  // API args: [subaccount(0), market(1), ...]
  if (
    fnName === "cancel_bulk_order_to_subaccount" ||
    fnName === "cancel_twap_orders_to_subaccount" ||
    fnName === "cancel_tp_sl_order_for_position"
  ) {
    if (args.length < 2) return undefined;
    return {
      actionType: "perp order",
      dex: DECIBEL_CONTRACT,
      orderType: "cancel",
      side: undefined,
      market: extractObjectInner(args[1]),
      size: undefined,
      price: undefined,
    };
  }

  return undefined;
}

const DECIBEL_ORDER_EMOJI: Record<DecibelPerpOrder["orderType"], string> = {
  limit: "📋",
  market: "⚡",
  cancel: "❌",
  bulk: "📦",
  twap: "⏱️",
};

const decibelPerpOrderAction = (action: DecibelPerpOrder, i: number) => {
  const emoji = DECIBEL_ORDER_EMOJI[action.orderType];
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <span>
          {emoji}{" "}
          <TxnCopy messageKey={`decibel.orderType.${action.orderType}`} />
        </span>
        {action.side && (
          <TxnCopy
            messageKey={
              action.side === "buy" ? "txn.action.buy" : "txn.action.sell"
            }
          />
        )}
        {action.size && (
          <TxnCopy messageKey="txn.action.size" vars={{size: action.size}} />
        )}
        {action.price && (
          <TxnCopy
            messageKey="txn.action.atPrice"
            vars={{price: action.price}}
          />
        )}
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const DecibelDepositWithdrawContent = ({
  action,
  coinData,
}: {
  action: DecibelPerpDeposit | DecibelPerpWithdraw;
  coinData: {data: CoinDescription[]} | undefined;
}) => {
  const {data: assetMetadata} = useGetAssetMetadata(action.asset);
  const assetCoin = findCoinData(coinData?.data ?? [], action.asset);
  const decimals = assetCoin?.decimals ?? assetMetadata?.decimals ?? 0;

  return (
    <React.Fragment>
      <CurrencyValue amount={String(action.amount)} decimals={decimals} />
      <HashButton
        hash={action.asset}
        type={
          action.asset.includes("::") ? HashType.COIN : HashType.FUNGIBLE_ASSET
        }
        img={assetCoin?.logoUrl}
        size="small"
      />
    </React.Fragment>
  );
};

const decibelPerpDepositAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: DecibelPerpDeposit,
  i: number,
) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.depositDecibel" />
        <DecibelDepositWithdrawContent action={action} coinData={coinData} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};

const decibelPerpWithdrawAction = (
  coinData: {data: CoinDescription[]} | undefined,
  action: DecibelPerpWithdraw,
  i: number,
) => {
  return (
    <Box
      key={`action-${i}`}
      sx={{
        marginBottom: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1,
        rowGap: 0.5,
        width: "100%",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
          flexWrap: "wrap",
        }}
      >
        <TxnCopy messageKey="txn.action.withdrawDecibel" />
        <DecibelDepositWithdrawContent action={action} coinData={coinData} />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          width: {xs: "100%", sm: "auto"},
        }}
      >
        <TxnCopy messageKey="txn.action.on" />
        <HashButton hash={action.dex} type={HashType.ACCOUNT} />
      </Box>
    </Box>
  );
};
