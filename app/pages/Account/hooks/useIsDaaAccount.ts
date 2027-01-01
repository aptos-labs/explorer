import {useGetUserTransactionFunctionInfo} from "../../../api/hooks/useUserTransactionFunctionInfo";

const DAA_FUNCTION_INFOS = new Set([
  "0000000000000000000000000000000000000000000000000000000000000001::solana_derivable_account::authenticate",
  "0000000000000000000000000000000000000000000000000000000000000001::ethereum_derivable_account::authenticate",
]);

export type DaaProbeContext = {
  address: string;
  notFoundOnNetwork?: boolean;
  isMultisig?: boolean;
  isToken?: boolean;
  isObject?: boolean;
  /** Wait for account layout resource probes before querying the indexer. */
  layoutFetched?: boolean;
  /** On-chain `0x1::account::Account.sequence_number` when the resource exists. */
  sequenceNumber?: string;
  /** For stateless accounts without an Account resource, whether any sent user_transaction exists. */
  hasSentTransactions?: boolean;
};

/**
 * Pure gating predicate for the Indexer GraphQL DAA probe.
 * Skips Objects, Tokens, Multisigs, missing addresses, unsettled layout probes,
 * accounts with `sequence_number === "0"` (no sent sequence-number txns), and
 * stateless accounts that have not sent any transactions.
 */
export function shouldProbeDaaAccount({
  address,
  notFoundOnNetwork = false,
  isMultisig = false,
  isToken = false,
  isObject = false,
  layoutFetched,
  sequenceNumber,
  hasSentTransactions,
}: DaaProbeContext): boolean {
  if (!address || notFoundOnNetwork || isMultisig || isToken || isObject) {
    return false;
  }
  if (layoutFetched === false) {
    return false;
  }
  if (sequenceNumber !== undefined) {
    return sequenceNumber !== "0" || hasSentTransactions === true;
  }
  if (hasSentTransactions !== undefined) {
    return hasSentTransactions;
  }
  return true;
}

/**
 * Determines if an account is a Derivable Aptos Account (DAA) by checking
 * the first entry_function_payload transaction for abstract signature patterns
 * that indicate Solana or Ethereum derivable accounts.
 */
export function useIsDaaAccount(
  address: string,
  options?: {enabled?: boolean; sequenceNumber?: string},
): boolean {
  const enabled = (options?.enabled ?? true) && options?.sequenceNumber !== "0";

  // Get the first user transaction function info to check if it's a known DAA type
  const {data: userTransactionFunctionInfos} =
    useGetUserTransactionFunctionInfo(1, address, {enabled});

  // Check if this is a known DAA type (Solana or Ethereum derivable account)
  if (
    userTransactionFunctionInfos &&
    userTransactionFunctionInfos.length > 0 &&
    DAA_FUNCTION_INFOS.has(
      userTransactionFunctionInfos[0].signature.function_info,
    )
  ) {
    return true;
  }

  return false;
}
