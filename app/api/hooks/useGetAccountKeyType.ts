import {type UseQueryResult, useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import {
  useAptosClient,
  useNetworkValue,
  useSdkV2Client,
} from "../../global-config";
import {
  type AccountKeyTypeInfo,
  extractAccountKeyTypeFromSignature,
  extractAuthenticatorForAccount,
} from "../../pages/Account/utils/accountKeyType";
import {
  type AccountPublicKeyInfo,
  extractAccountPublicKeyFromSignature,
  verifyAccountPublicKey,
} from "../../pages/Account/utils/accountPublicKey";
import {tryStandardizeAddress} from "../../utils";
import type {AptosSdkClient} from "../aptosSdkClient";
import {
  fetchAccountTransactionsFromArchival,
  headersFromAptosClient,
  networkNameFromAptosClient,
} from "../archivalNode";
import {getTransaction, type ResponseError} from "../client";
import {getAccountTransactions} from "../index";
import {
  type IndexerUserTransactionRow,
  mapIndexerUserTransaction,
} from "../indexerTransaction";
import type {AptosClient} from "../legacyClient";
import {isPrunedOrNotFoundError} from "../prunedTransaction";
import {useGetIsGraphqlClientSupported} from "./useGraphqlClient";

export type AccountKeyTypeResult = {
  /** Structured key type info derived from the latest sender transaction. */
  keyType: AccountKeyTypeInfo | null;
  /**
   * Public key(s) and derived authentication key extracted from the latest
   * sender transaction. Callers must verify `derivedAuthenticationKey` against
   * the account's current on-chain `authentication_key` before displaying it.
   */
  publicKey: AccountPublicKeyInfo | null;
  /** Version of the transaction the key type was inferred from. */
  transactionVersion: string | null;
  /** Hash of the transaction the key type was inferred from. */
  transactionHash: string | null;
};

const EMPTY_RESULT: AccountKeyTypeResult = {
  keyType: null,
  publicKey: null,
  transactionVersion: null,
  transactionHash: null,
};

const ACCOUNT_USER_TXN_BY_SEQ_QUERY = `
  query AccountUserTransactionBySeq($sender: String!, $sequenceNumber: bigint!) {
    user_transactions(
      where: {sender: {_eq: $sender}, sequence_number: {_eq: $sequenceNumber}}
      limit: 1
    ) {
      version
      sender
      sequence_number
      max_gas_amount
      gas_unit_price
      expiration_timestamp_secs
      timestamp
      entry_function_id_str
      parent_signature_type
      signature {
        type
        signer
        public_key
        signature
        is_sender_primary
        public_key_type
        any_signature_type
        function_info
        threshold
        public_key_indices
      }
    }
  }
`;

const ACCOUNT_LATEST_SENT_VERSION_QUERY = `
  query AccountLatestSentVersion($address: String!) {
    recent: account_transactions(
      where: {account_address: {_eq: $address}}
      order_by: {transaction_version: desc}
      limit: 10
    ) {
      transaction_version
      user_transaction {
        version
        sender
      }
    }
    fallback: user_transactions(
      where: {sender: {_eq: $address}}
      limit: 1
    ) {
      version
    }
  }
`;

const ACCOUNT_RECENT_SENT_VERSION_QUERY = `
  query AccountRecentSentVersion($address: String!) {
    recent: account_transactions(
      where: {account_address: {_eq: $address}}
      order_by: {transaction_version: desc}
      limit: 10
    ) {
      transaction_version
      user_transaction {
        version
        sender
      }
    }
  }
`;

type RecentAccountTxnRow = {
  transaction_version?: number | string | null;
  user_transaction?: {
    version?: number | string | null;
    sender?: string | null;
  } | null;
};

type AccountLatestSentVersionResponse = {
  recent?: RecentAccountTxnRow[] | null;
  fallback?: Array<{version?: number | string | null}> | null;
};

function parseSequenceNumber(
  sequenceNumber: string | undefined,
): bigint | null {
  if (!sequenceNumber) return null;
  const trimmed = sequenceNumber.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

function parseVersionBigInt(value: unknown): bigint | null {
  if (typeof value === "bigint") return value >= 0n ? value : null;
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    try {
      return BigInt(value.trim());
    } catch {
      return null;
    }
  }
  return null;
}

function findLatestSentVersionFromRecent(
  rows: RecentAccountTxnRow[] | null | undefined,
  standardizedAddress: string,
  minVersionExclusive?: bigint,
): string | null {
  if (!rows?.length) return null;
  for (const row of rows) {
    const sender = row.user_transaction?.sender;
    if (!sender || tryStandardizeAddress(sender) !== standardizedAddress) {
      continue;
    }
    const rawVersion = row.user_transaction?.version ?? row.transaction_version;
    const versionBigInt = parseVersionBigInt(rawVersion);
    if (versionBigInt === null) continue;
    if (
      minVersionExclusive !== undefined &&
      versionBigInt <= minVersionExclusive
    ) {
      continue;
    }
    return versionBigInt.toString();
  }
  return null;
}

function extractResultFromTransaction(
  txn: Types.Transaction | null | undefined,
  address: string,
): AccountKeyTypeResult {
  if (!txn) {
    return EMPTY_RESULT;
  }
  const userTxn = txn as Partial<Types.Transaction_UserTransaction>;
  const authenticator = extractAuthenticatorForAccount(
    userTxn.signature,
    userTxn.sender,
    address,
  );
  const keyType = authenticator
    ? (extractAccountKeyTypeFromSignature(authenticator) ?? null)
    : null;
  const publicKey = authenticator
    ? extractAccountPublicKeyFromSignature(authenticator)
    : null;
  return {
    keyType,
    publicKey,
    transactionVersion: userTxn.version ?? null,
    transactionHash: userTxn.hash || null,
  };
}

async function fetchIndexerUserTxnBySequence(
  sdkV2Client: AptosSdkClient,
  standardizedAddress: string,
  targetSeq: bigint,
): Promise<Types.Transaction | null> {
  const data = await sdkV2Client.queryIndexer<{
    user_transactions?: IndexerUserTransactionRow[] | null;
  }>({
    query: {
      query: ACCOUNT_USER_TXN_BY_SEQ_QUERY,
      variables: {
        sender: standardizedAddress,
        sequenceNumber: targetSeq.toString(),
      },
    },
  });

  const row = data?.user_transactions?.[0];
  if (!row) return null;

  const sigType = row.signature?.type;
  const needsFullRestForMultiSig =
    !row.signature ||
    sigType === "multi_key_signature" ||
    sigType === "multi_ed25519_signature";

  if (
    needsFullRestForMultiSig &&
    row.version !== undefined &&
    row.version !== null
  ) {
    try {
      return await getTransaction(String(row.version), sdkV2Client);
    } catch {
      // Fall back to the indexer row we already have.
    }
  }

  return mapIndexerUserTransaction(row);
}

export type ResolveAccountKeyTypeParams = {
  address: string;
  sequenceNumber: string | undefined;
  authenticationKey?: string;
  aptosClient: AptosClient;
  sdkV2Client: AptosSdkClient;
  graphqlSupported: boolean;
  signal?: AbortSignal;
};

/**
 * Resolve an account's key type and verifiable public key from its latest
 * submitted transaction across:
 *   1. Serving fullnode REST (`/accounts/:addr/transactions?start=seq-1&limit=1`)
 *   2. Archival node REST (without API credentials) when the serving fullnode
 *      has pruned that sequence number (returns `[]` or 410/404)
 *   3. Indexer GraphQL (`user_transactions` by `(sender, sequence_number)`)
 *      when archival is unavailable or misses
 *   4. For `sequence_number === 0` (AIP-115 stateless / AIP-123 orderless
 *      accounts) or rotated accounts whose `seqNum - 1` key no longer matches
 *      `authentication_key`, a bounded GraphQL lookup for recent orderless
 *      transactions sent by the account.
 */
export async function resolveAccountKeyType({
  address,
  sequenceNumber,
  authenticationKey,
  aptosClient,
  sdkV2Client,
  graphqlSupported,
  signal,
}: ResolveAccountKeyTypeParams): Promise<AccountKeyTypeResult> {
  const seqNum = parseSequenceNumber(sequenceNumber);
  if (seqNum === null) {
    return EMPTY_RESULT;
  }

  const standardizedAddress = tryStandardizeAddress(address) ?? address;
  const fullnodeUrl = sdkV2Client.config?.fullnode || aptosClient.nodeUrl;
  const fullnodeHeaders = headersFromAptosClient(sdkV2Client);
  const network = networkNameFromAptosClient(sdkV2Client);

  if (seqNum === 0n) {
    if (!graphqlSupported) {
      return EMPTY_RESULT;
    }
    try {
      const response =
        await sdkV2Client.queryIndexer<AccountLatestSentVersionResponse>({
          query: {
            query: ACCOUNT_LATEST_SENT_VERSION_QUERY,
            variables: {address: standardizedAddress},
          },
        });
      const latestVersion =
        findLatestSentVersionFromRecent(
          response?.recent,
          standardizedAddress,
        ) ??
        (response?.fallback?.[0]?.version !== undefined &&
        response.fallback[0].version !== null
          ? String(response.fallback[0].version)
          : null);
      if (!latestVersion) {
        return EMPTY_RESULT;
      }
      const txn = await getTransaction(latestVersion, sdkV2Client);
      return extractResultFromTransaction(txn, address);
    } catch {
      return EMPTY_RESULT;
    }
  }

  const targetSeq = seqNum - 1n;
  let latest: Types.Transaction | undefined;

  // Step 1: Serving fullnode REST
  try {
    const transactions = await getAccountTransactions(
      {address, start: Number(targetSeq), limit: 1},
      aptosClient,
    );
    latest = transactions[0];
  } catch (error) {
    if (!isPrunedOrNotFoundError(error)) {
      throw error;
    }
  }

  // Step 2: Archival node REST (pruned fullnodes return HTTP 200 `[]` or 410/404)
  if (!latest && fullnodeUrl) {
    const archived = await fetchAccountTransactionsFromArchival(
      fullnodeUrl,
      address,
      {start: targetSeq, limit: 1},
      fullnodeHeaders,
      signal,
      network,
    );
    if (archived && archived.length > 0) {
      latest = archived[0] as Types.Transaction;
    }
  }

  // Step 3: Indexer GraphQL fallback when archival is unavailable or misses
  if (!latest && graphqlSupported) {
    try {
      const indexed = await fetchIndexerUserTxnBySequence(
        sdkV2Client,
        standardizedAddress,
        targetSeq,
      );
      if (indexed) {
        latest = indexed;
      }
    } catch {
      // Do not hide a clean empty result if the optional indexer fallback fails.
    }
  }

  const primaryResult = extractResultFromTransaction(latest, address);

  // Step 4: If the account rotated its auth key after its last sequence-numbered
  // transaction and subsequently sent an orderless transaction, check the
  // bounded recent account_transactions window for a newer sender txn.
  const publicKeyMismatchesAuthKey =
    Boolean(authenticationKey) &&
    Boolean(primaryResult.publicKey) &&
    !verifyAccountPublicKey(primaryResult.publicKey, authenticationKey);
  if (
    graphqlSupported &&
    primaryResult.transactionVersion &&
    (publicKeyMismatchesAuthKey || !primaryResult.keyType)
  ) {
    const currentVersion = parseVersionBigInt(primaryResult.transactionVersion);
    if (currentVersion !== null) {
      try {
        const recentResp = await sdkV2Client.queryIndexer<{
          recent?: RecentAccountTxnRow[] | null;
        }>({
          query: {
            query: ACCOUNT_RECENT_SENT_VERSION_QUERY,
            variables: {address: standardizedAddress},
          },
        });
        const newerVersion = findLatestSentVersionFromRecent(
          recentResp?.recent,
          standardizedAddress,
          currentVersion,
        );
        if (newerVersion) {
          const newerTxn = await getTransaction(newerVersion, sdkV2Client);
          const newerResult = extractResultFromTransaction(newerTxn, address);
          if (newerResult.keyType) {
            return newerResult;
          }
        }
      } catch {
        // Keep the sequence-numbered result when the optional orderless check fails.
      }
    }
  }

  return primaryResult;
}

/**
 * Identify an account's key type by inspecting the most recent transaction it
 * submitted. The Aptos REST API does not expose the public-key scheme on the
 * account resource itself; the latest transaction's authenticator is the
 * authoritative on-chain signal.
 */
export function useGetAccountKeyType(
  address: string,
  sequenceNumber: string | undefined,
  options?: {enabled?: boolean; authenticationKey?: string},
): UseQueryResult<AccountKeyTypeResult, ResponseError> {
  const networkValue = useNetworkValue();
  const aptosClient = useAptosClient();
  const sdkV2Client = useSdkV2Client();
  const graphqlSupported = useGetIsGraphqlClientSupported();
  const enabled = options?.enabled ?? true;
  const authenticationKey = options?.authenticationKey;
  const seqNum = parseSequenceNumber(sequenceNumber);
  const hasSequenceNumberTxns = seqNum !== null && seqNum > 0n;

  return useQuery<AccountKeyTypeResult, ResponseError>({
    queryKey: [
      "accountKeyType",
      {address, sequenceNumber, authenticationKey},
      networkValue,
    ],
    queryFn: ({signal}) =>
      resolveAccountKeyType({
        address,
        sequenceNumber,
        authenticationKey,
        aptosClient,
        sdkV2Client,
        graphqlSupported,
        signal,
      }),
    enabled: enabled && !!address,
    // For seqNum > 0, `seqNum - 1` is immutable on-chain until `sequenceNumber`
    // advances (which changes `queryKey`), so cache aggressively.
    staleTime: hasSequenceNumberTxns ? 10 * 60 * 1000 : 5 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}
