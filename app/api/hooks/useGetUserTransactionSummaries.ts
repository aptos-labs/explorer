import {queryOptions, useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import {standardizeAddress, tryStandardizeAddress} from "../../utils";
import {
  type IndexerBlockMetadataRow,
  type IndexerQueryable,
  indexerTimestampToMicros,
  indexerTimestampToUnixSeconds,
  mapIndexerBlockMetadataTransaction,
  markIndexerSourced,
} from "../indexerTransaction";
import {useGetIsGraphqlClientSupported} from "./useGraphqlClient";

/** Aptos Indexer GraphQL caps individual list queries at 100 rows. */
export const INDEXER_SUMMARY_ROW_LIMIT = 100;

/**
 * Number of transaction versions per aliased `fungible_asset_activities` chunk
 * inside a single batched GraphQL query. Keeps each chunk well below the
 * 100-row Hasura cap so pages of 20-25 transactions resolve in 1 HTTP call.
 */
export const TRANSFER_ACTIVITIES_CHUNK_SIZE = 10;

export type IndexerTransferActivity = {
  transaction_version: number | string;
  amount?: number | string | null;
  asset_type?: string | null;
  owner_address?: string | null;
  type?: string | null;
  event_index?: number | string | null;
  metadata?: {
    asset_type?: string | null;
    decimals?: number | null;
    symbol?: string | null;
  } | null;
};

export type IndexerBatchGasActivity = {
  transaction_version: number | string;
  amount?: number | string | null;
  is_gas_fee?: boolean | null;
  is_transaction_success?: boolean | null;
  gas_fee_payer_address?: string | null;
  storage_refund_amount?: number | string | null;
};

export type IndexerBatchSignatureRow = {
  transaction_version: number | string;
  type: string;
  signer: string;
  is_sender_primary: boolean;
  public_key_type?: string | null;
  any_signature_type?: string | null;
};

export type IndexerBatchUserTransactionRow = {
  version: number | string;
  sender: string;
  sequence_number?: number | string | null;
  max_gas_amount?: number | string | null;
  gas_unit_price?: number | string | null;
  expiration_timestamp_secs?: string | null;
  timestamp: string;
  entry_function_id_str?: string | null;
  parent_signature_type?: string | null;
};

export type UserTransactionSummariesResponse = {
  user_transactions?: IndexerBatchUserTransactionRow[] | null;
  block_metadata_transactions?: IndexerBlockMetadataRow[] | null;
  signatures?: IndexerBatchSignatureRow[] | null;
  gas_activities?: IndexerBatchGasActivity[] | null;
  [chunkAlias: string]: unknown;
};

export type SummaryCounterparty = {
  address: string;
  role: "receiver" | "smartContract";
};

export type UserTransactionSummary = {
  transaction: Types.Transaction;
  counterparty?: SummaryCounterparty;
  transferActivities: IndexerTransferActivity[];
};

/**
 * Coin & fungible-asset transfer entry functions whose counterparty is a
 * single receiver address. When the transaction succeeds with a single distinct
 * deposit owner in `fungible_asset_activities`, that owner is the receiver.
 */
const SINGLE_RECEIVER_FA_TRANSFER_FUNCTIONS = new Set([
  "0x1::coin::transfer",
  "0x1::aptos_account::transfer_coins",
  "0x1::aptos_account::transfer",
  "0x1::aptos_account::fungible_transfer_only",
  "0x1::aptos_account::transfer_fungible_assets",
  "0x1::primary_fungible_store::transfer",
  "0x1::fungible_asset::transfer",
  "0x1::dispatchable_fungible_asset::transfer",
]);

const BATCH_FA_TRANSFER_FUNCTION =
  "0x1::aptos_account::batch_transfer_fungible_assets";

/**
 * Non-FA object/NFT transfers whose receiver lives only in `payload.arguments`
 * and does not emit `fungible_asset_activities` deposits. Rows calling these
 * fall back to fullnode REST so the Receiver column stays exact.
 */
const NON_FA_RECEIVER_TRANSFER_FUNCTIONS = new Set([
  "0x1::object::transfer",
  "0x1::object::transfer_call",
  "0x4::aptos_token::mint_soul_bound",
]);

export function toBigIntOrNull(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
    return BigInt(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^-?\d+$/.test(trimmed)) {
      return BigInt(trimmed);
    }
    const wholeDecimal = /^(-?\d+)\.0+$/.exec(trimmed);
    if (wholeDecimal) {
      return BigInt(wholeDecimal[1]);
    }
  }
  return null;
}

function asString(value: unknown, fallback = "0"): string {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function normalizeVersions(versions: readonly number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const v of versions) {
    if (Number.isFinite(v) && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

export function chunkVersions(
  versions: readonly number[],
  chunkSize: number = TRANSFER_ACTIVITIES_CHUNK_SIZE,
): number[][] {
  const effectiveSize = Math.max(1, Math.floor(chunkSize));
  const chunks: number[][] = [];
  for (let i = 0; i < versions.length; i += effectiveSize) {
    chunks.push(versions.slice(i, i + effectiveSize));
  }
  return chunks;
}

/**
 * Build a single batched Indexer GraphQL query for a page of transaction
 * versions. Gas rows are fetched separately (`is_gas_fee: true`, ≤1 row per
 * version) and non-gas transfer rows are split into aliased chunks of
 * `TRANSFER_ACTIVITIES_CHUNK_SIZE` versions so each chunk has its own 100-row
 * Hasura budget.
 */
export function buildUserTransactionSummariesQuery(chunkCount: number): string {
  const varDecls = ["$versions: [bigint!]!"];
  const transferAliases: string[] = [];

  for (let i = 0; i < chunkCount; i++) {
    varDecls.push(`$t${i}Versions: [bigint!]!`);
    transferAliases.push(`  t${i}: fungible_asset_activities(
    where: {
      transaction_version: {_in: $t${i}Versions}
      is_gas_fee: {_eq: false}
    }
    order_by: [{transaction_version: desc}, {event_index: asc}]
    limit: ${INDEXER_SUMMARY_ROW_LIMIT}
  ) {
    transaction_version
    amount
    asset_type
    owner_address
    type
    event_index
    metadata {
      asset_type
      decimals
      symbol
    }
  }`);
  }

  return `query UserTransactionSummaries(${varDecls.join(", ")}) {
  user_transactions(where: {version: {_in: $versions}}) {
    version
    sender
    sequence_number
    max_gas_amount
    gas_unit_price
    expiration_timestamp_secs
    timestamp
    entry_function_id_str
    parent_signature_type
  }
  block_metadata_transactions(where: {version: {_in: $versions}}) {
    version
    block_height
    id
    epoch
    round
    proposer
    timestamp
  }
  signatures(
    where: {transaction_version: {_in: $versions}}
    order_by: [{transaction_version: desc}]
    limit: ${INDEXER_SUMMARY_ROW_LIMIT}
  ) {
    transaction_version
    type
    signer
    is_sender_primary
    public_key_type
    any_signature_type
  }
  gas_activities: fungible_asset_activities(
    where: {transaction_version: {_in: $versions}, is_gas_fee: {_eq: true}}
  ) {
    transaction_version
    amount
    is_gas_fee
    is_transaction_success
    gas_fee_payer_address
    storage_refund_amount
  }
${transferAliases.join("\n")}
}`;
}

export function buildUserTransactionSummariesVariables(
  versions: readonly number[],
): {
  query: string;
  variables: Record<string, number[]>;
  chunks: number[][];
} {
  const uniqueVersions = normalizeVersions(versions);
  const chunks = chunkVersions(uniqueVersions, TRANSFER_ACTIVITIES_CHUNK_SIZE);
  const variables: Record<string, number[]> = {versions: uniqueVersions};
  chunks.forEach((chunk, index) => {
    variables[`t${index}Versions`] = chunk;
  });
  return {
    query: buildUserTransactionSummariesQuery(chunks.length),
    variables,
    chunks,
  };
}

function toLeafAuthenticator(
  row: IndexerBatchSignatureRow,
  feePayerAddress?: string,
): Record<string, unknown> {
  const leaf: Record<string, unknown> = {
    type: row.type || "ed25519_signature",
    public_key: "",
    signature: "",
  };
  if (row.public_key_type) {
    leaf.public_key_type = row.public_key_type;
  }
  if (row.any_signature_type) {
    leaf.any_signature_type = row.any_signature_type;
  }
  if (feePayerAddress) {
    leaf.fee_payer_address = feePayerAddress;
  }
  return leaf;
}

function toSignerAuthenticator(
  rows: IndexerBatchSignatureRow[],
  feePayerAddress?: string,
): Record<string, unknown> {
  if (rows.length === 0) {
    return {type: "no_account_signature"};
  }
  if (rows.length === 1) {
    return toLeafAuthenticator(rows[0], feePayerAddress);
  }
  return {
    type: "multi_key_signature",
    signatures: rows.map((r) => ({
      signature: {
        type:
          r.any_signature_type ||
          r.public_key_type ||
          r.type ||
          "ed25519_signature",
      },
    })),
    ...(feePayerAddress ? {fee_payer_address: feePayerAddress} : {}),
  };
}

function mapBatchSignatures(
  rows: IndexerBatchSignatureRow[] | undefined,
  sender: string,
  parentSignatureType: string | null | undefined,
  feePayerAddress?: string,
): Types.TransactionSignature | undefined {
  if (!rows || rows.length === 0) return undefined;

  const stdSender = tryStandardizeAddress(sender);
  const stdFeePayer = feePayerAddress
    ? tryStandardizeAddress(feePayerAddress)
    : undefined;
  const isFeePayerTxn =
    parentSignatureType === "fee_payer_signature" ||
    Boolean(stdFeePayer && stdFeePayer !== stdSender);

  const senderRows: IndexerBatchSignatureRow[] = [];
  const feePayerRows: IndexerBatchSignatureRow[] = [];
  const secondaryBySigner = new Map<string, IndexerBatchSignatureRow[]>();

  for (const row of rows) {
    const stdSigner = tryStandardizeAddress(row.signer) ?? row.signer;
    if (row.is_sender_primary || (stdSender && stdSigner === stdSender)) {
      senderRows.push(row);
    } else if (isFeePayerTxn && stdFeePayer && stdSigner === stdFeePayer) {
      feePayerRows.push(row);
    } else {
      const existing = secondaryBySigner.get(stdSigner);
      if (existing) {
        existing.push(row);
      } else {
        secondaryBySigner.set(stdSigner, [row]);
      }
    }
  }

  if (feePayerRows.length === 0 && secondaryBySigner.size === 0) {
    return toSignerAuthenticator(
      senderRows.length > 0 ? senderRows : rows,
      feePayerAddress,
    ) as unknown as Types.TransactionSignature;
  }

  const secondarySigners = Array.from(secondaryBySigner.values()).map((group) =>
    toSignerAuthenticator(group),
  );

  if (isFeePayerTxn && feePayerRows.length > 0) {
    return {
      type: "fee_payer_signature",
      sender: toSignerAuthenticator(senderRows),
      secondary_signers: secondarySigners,
      fee_payer_signer: toSignerAuthenticator(feePayerRows),
      ...(feePayerAddress ? {fee_payer_address: feePayerAddress} : {}),
    } as unknown as Types.TransactionSignature;
  }

  return {
    type: "multi_agent_signature",
    sender: toSignerAuthenticator(senderRows),
    secondary_signers: secondarySigners,
  } as unknown as Types.TransactionSignature;
}

function isDepositActivity(activity: IndexerTransferActivity): boolean {
  return Boolean(activity.type && /Deposit(?:Event)?$/i.test(activity.type));
}

function resolveBatchCounterparty(
  entryFunctionId: string,
  success: boolean,
  transfers: readonly IndexerTransferActivity[],
): {resolved: true; counterparty: SummaryCounterparty} | {resolved: false} {
  if (NON_FA_RECEIVER_TRANSFER_FUNCTIONS.has(entryFunctionId)) {
    return {resolved: false};
  }

  if (
    SINGLE_RECEIVER_FA_TRANSFER_FUNCTIONS.has(entryFunctionId) ||
    entryFunctionId === BATCH_FA_TRANSFER_FUNCTION
  ) {
    if (!success) {
      // Failed transfers emit no deposit activities; fall back to REST payload.arguments.
      return {resolved: false};
    }

    const depositOwners = new Set<string>();
    for (const act of transfers) {
      if (!isDepositActivity(act)) continue;
      const owner = tryStandardizeAddress(act.owner_address ?? "");
      if (owner) {
        depositOwners.add(owner);
      }
    }

    if (depositOwners.size === 1) {
      const [receiver] = depositOwners;
      return {
        resolved: true,
        counterparty: {address: receiver, role: "receiver"},
      };
    }

    if (
      entryFunctionId === BATCH_FA_TRANSFER_FUNCTION &&
      depositOwners.size > 1
    ) {
      // Multi-recipient batch transfers display the framework smart contract.
      return {
        resolved: true,
        counterparty: {
          address: standardizeAddress(entryFunctionId.split("::")[0]),
          role: "smartContract",
        },
      };
    }

    return {resolved: false};
  }

  const contractPrefix = entryFunctionId.split("::")[0];
  const smartContractAddr = tryStandardizeAddress(contractPrefix);
  if (!smartContractAddr) {
    return {resolved: false};
  }

  return {
    resolved: true,
    counterparty: {
      address: smartContractAddr,
      role: "smartContract",
    },
  };
}

function collectTruncatedVersions(
  chunkVersionsList: readonly number[],
  rows: readonly {transaction_version: number | string}[],
  truncatedOut: Set<number>,
): void {
  if (rows.length < INDEXER_SUMMARY_ROW_LIMIT) {
    return;
  }
  // Queries are ordered by transaction_version desc. Any version <= the lowest
  // version returned in a saturated 100-row slice may have missing rows.
  let minReturned = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const v = Number(row.transaction_version);
    if (Number.isFinite(v) && v < minReturned) {
      minReturned = v;
    }
  }
  for (const v of chunkVersionsList) {
    if (v <= minReturned) {
      truncatedOut.add(v);
    }
  }
}

/**
 * Convert a batched GraphQL `UserTransactionSummaries` response into a Map of
 * version -> `UserTransactionSummary`.
 *
 * Any version that cannot be faithfully represented for all table columns
 * (missing gas/status, empty entry function such as script/multisig/encrypted,
 * non-FA receiver transfer, ambiguous transfer counterparty, non-user/non-BMT
 * system transaction, or truncated 100-row slice) is intentionally omitted from
 * the returned map so `UserTransactionsTable` falls back to throttled fullnode
 * REST for that specific row only.
 */
export function mapUserTransactionSummariesResult(
  versions: readonly number[],
  data: UserTransactionSummariesResponse | null | undefined,
): Map<number, UserTransactionSummary> {
  const summaries = new Map<number, UserTransactionSummary>();
  if (!data) return summaries;

  const uniqueVersions = normalizeVersions(versions);
  if (uniqueVersions.length === 0) return summaries;

  const truncatedVersions = new Set<number>();

  // Group signatures by version and detect 100-row truncation.
  const signaturesByVersion = new Map<number, IndexerBatchSignatureRow[]>();
  const rawSignatures = Array.isArray(data.signatures) ? data.signatures : [];
  collectTruncatedVersions(uniqueVersions, rawSignatures, truncatedVersions);
  for (const sig of rawSignatures) {
    const v = Number(sig.transaction_version);
    if (!Number.isFinite(v)) continue;
    const list = signaturesByVersion.get(v);
    if (list) {
      list.push(sig);
    } else {
      signaturesByVersion.set(v, [sig]);
    }
  }

  // Group gas activities by version (<=1 row per version).
  const gasByVersion = new Map<number, IndexerBatchGasActivity>();
  const rawGas = Array.isArray(data.gas_activities) ? data.gas_activities : [];
  for (const gas of rawGas) {
    const v = Number(gas.transaction_version);
    if (!Number.isFinite(v)) continue;
    if (!gasByVersion.has(v)) {
      gasByVersion.set(v, gas);
    }
  }

  // Collect chunked non-gas transfer activities and detect per-chunk truncation.
  const transfersByVersion = new Map<number, IndexerTransferActivity[]>();
  const chunks = chunkVersions(uniqueVersions, TRANSFER_ACTIVITIES_CHUNK_SIZE);
  chunks.forEach((chunk, index) => {
    const rawChunk = data[`t${index}`];
    if (!Array.isArray(rawChunk)) {
      // Unexpected missing chunk field: mark chunk versions for safe REST fallback.
      for (const v of chunk) {
        truncatedVersions.add(v);
      }
      return;
    }
    const chunkRows = rawChunk as IndexerTransferActivity[];
    collectTruncatedVersions(chunk, chunkRows, truncatedVersions);
    for (const act of chunkRows) {
      const v = Number(act.transaction_version);
      if (!Number.isFinite(v)) continue;
      const list = transfersByVersion.get(v);
      if (list) {
        list.push(act);
      } else {
        transfersByVersion.set(v, [act]);
      }
    }
  });

  // Map user transactions first.
  const rawUsers = Array.isArray(data.user_transactions)
    ? data.user_transactions
    : [];
  for (const row of rawUsers) {
    const version = Number(row.version);
    if (!Number.isFinite(version) || truncatedVersions.has(version)) {
      continue;
    }

    const entryFunctionId = row.entry_function_id_str?.trim();
    if (!entryFunctionId || entryFunctionId.split("::").length < 3) {
      // Scripts (incl. faucet), multisig payloads, and encrypted payloads need
      // fullnode REST for accurate function chip rendering.
      continue;
    }

    const gasRow = gasByVersion.get(version);
    if (!gasRow || typeof gasRow.is_transaction_success !== "boolean") {
      // Require gas activity to verify execution status and gas cost.
      continue;
    }

    const feeOctas = toBigIntOrNull(gasRow.amount);
    const gasUnitPrice = toBigIntOrNull(row.gas_unit_price ?? 0);
    if (
      feeOctas === null ||
      gasUnitPrice === null ||
      feeOctas < 0n ||
      gasUnitPrice < 0n
    ) {
      continue;
    }

    if (
      (gasUnitPrice === 0n && feeOctas > 0n) ||
      (gasUnitPrice > 0n && feeOctas % gasUnitPrice !== 0n)
    ) {
      continue;
    }

    const gasUsed = gasUnitPrice > 0n ? feeOctas / gasUnitPrice : 0n;
    const refundOctas = toBigIntOrNull(gasRow.storage_refund_amount ?? 0) ?? 0n;
    if (refundOctas < 0n) {
      continue;
    }
    const success = gasRow.is_transaction_success;
    const feePayerAddress = gasRow.gas_fee_payer_address || undefined;

    const transfers = transfersByVersion.get(version) ?? [];
    const counterpartyResult = resolveBatchCounterparty(
      entryFunctionId,
      success,
      transfers,
    );
    if (!counterpartyResult.resolved) {
      continue;
    }

    // Reconstruct the FeeStatement event so GasFeeValue renders exact net gas
    // (including storage refund and +/- semantic color) identically to REST.
    const events: Types.Event[] = [
      {
        guid: {creation_number: "0", account_address: "0x0"},
        sequence_number: "0",
        type: "0x1::transaction_fee::FeeStatement",
        data: {
          total_charge_gas_units: gasUsed.toString(),
          storage_fee_refund_octas: refundOctas.toString(),
        },
      },
    ];

    const transaction: Types.Transaction_UserTransaction = markIndexerSourced({
      type: "user_transaction",
      version: asString(row.version),
      hash: "",
      state_change_hash: "",
      event_root_hash: "",
      state_checkpoint_hash: null,
      gas_used: gasUsed.toString(),
      success,
      vm_status: success ? "Executed successfully" : "Execution failed",
      accumulator_root_hash: "",
      changes: [],
      sender: row.sender,
      sequence_number: asString(row.sequence_number),
      max_gas_amount: asString(row.max_gas_amount),
      gas_unit_price: gasUnitPrice.toString(),
      expiration_timestamp_secs: indexerTimestampToUnixSeconds(
        asString(row.expiration_timestamp_secs, ""),
      ),
      payload: {
        type: "entry_function_payload",
        function: entryFunctionId,
        type_arguments: [],
        arguments: [],
      },
      signature: mapBatchSignatures(
        signaturesByVersion.get(version),
        row.sender,
        row.parent_signature_type,
        feePayerAddress,
      ),
      events,
      timestamp: indexerTimestampToMicros(row.timestamp),
    });

    summaries.set(version, {
      transaction,
      counterparty: counterpartyResult.counterparty,
      transferActivities: transfers,
    });
  }

  // Map block metadata transactions (e.g. validator proposers on account txns).
  const rawBlockMeta = Array.isArray(data.block_metadata_transactions)
    ? data.block_metadata_transactions
    : [];
  for (const row of rawBlockMeta) {
    const version = Number(row.version);
    if (!Number.isFinite(version) || summaries.has(version)) {
      continue;
    }
    summaries.set(version, {
      transaction: mapIndexerBlockMetadataTransaction(row),
      transferActivities: [],
    });
  }

  return summaries;
}

export async function fetchUserTransactionSummaries(
  client: IndexerQueryable,
  versions: readonly number[],
): Promise<Map<number, UserTransactionSummary>> {
  const uniqueVersions = normalizeVersions(versions);
  if (uniqueVersions.length === 0) {
    return new Map();
  }

  const {query, variables} =
    buildUserTransactionSummariesVariables(uniqueVersions);

  const data = await client.queryIndexer<UserTransactionSummariesResponse>({
    query: {
      query,
      variables,
    },
  });

  return mapUserTransactionSummariesResult(uniqueVersions, data);
}

export function userTransactionSummariesQueryOptions(
  versions: readonly number[],
  client: IndexerQueryable,
  networkValue: string,
  enabled: boolean,
) {
  const uniqueVersions = normalizeVersions(versions);
  const versionsKey = uniqueVersions.join(",");

  return queryOptions({
    queryKey: ["userTransactionSummaries", versionsKey, networkValue],
    queryFn: () => fetchUserTransactionSummaries(client, uniqueVersions),
    enabled: enabled && uniqueVersions.length > 0,
    // Committed transaction versions are immutable.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}

export function useGetUserTransactionSummaries(
  versions: readonly number[],
  options?: {enabled?: boolean},
) {
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const isGraphqlSupported = useGetIsGraphqlClientSupported();
  const enabled = (options?.enabled ?? true) && isGraphqlSupported;

  return useQuery(
    userTransactionSummariesQueryOptions(
      versions,
      client,
      networkValue,
      enabled,
    ),
  );
}
