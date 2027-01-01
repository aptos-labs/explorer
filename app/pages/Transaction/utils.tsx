import {useQuery} from "@tanstack/react-query";
import type {Types} from "~/types/aptos";
import type {CoinDescription} from "../../api/hooks/useGetCoinList";
import {
  type IndexerTransferActivity,
  toBigIntOrNull,
} from "../../api/hooks/useGetUserTransactionSummaries";
import {TransactionTypeName} from "../../components/TransactionType";
import {getHardCodedCoins} from "../../data";
import {useNetworkValue, useSdkV2Client} from "../../global-config";
import type {NetworkName} from "../../lib/constants";
import {standardizeAddress, tryStandardizeAddress} from "../../utils";
import {extractDisplayableEntryFunctionPayload} from "../../utils/transactionPayload";

// Type definitions for specific Move resource structures
type FungibleStoreResource = Types.MoveResource & {
  data: {
    type: string;
    data: {
      balance: string;
      frozen: boolean;
      metadata: {inner: string};
    };
  };
};

type ObjectCoreResource = Types.MoveResource & {
  data: {
    type: string;
    data: {owner: string};
  };
};

export type TransactionCounterparty = {
  address: string;
  role: "receiver" | "smartContract";
};

// when the transaction counterparty is a "receiver",
//    the transaction is a user transfer (account A send money to account B)
// when the transaction counterparty is a "smartContract",
//    the transaction is a user interaction (account A interact with smart contract account B)
/**
 * Given a FungibleStore address, find the owner from ObjectCore in the
 * transaction's write-set changes.
 */
function resolveStoreOwner(
  transaction: Types.Transaction,
  storeAddr: string,
): string | undefined {
  if (!("changes" in transaction)) return undefined;
  const normalised = tryStandardizeAddress(storeAddr);
  if (!normalised) return undefined;

  for (const change of (transaction as {changes: Types.WriteSetChange[]})
    .changes) {
    if (change.type !== "write_resource" && change.type !== "create_resource") {
      continue;
    }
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

/** Event/payload module that identifies multisig (multi-signature) activity. */
const MULTISIG_ACCOUNT_MODULE = "0x1::multisig_account";

/**
 * True when a transaction is a multisig (multi-signature) transaction: either it
 * executes a multisig payload (`multisig_payload`) or it emits a
 * `0x1::multisig_account::*` event (e.g. `TransactionExecutionSucceeded`).
 */
export function isMultisigTransaction(transaction: Types.Transaction): boolean {
  if (
    "payload" in transaction &&
    transaction.payload?.type === "multisig_payload"
  ) {
    return true;
  }
  if ("events" in transaction) {
    return transaction.events.some((event) =>
      event.type.startsWith(`${MULTISIG_ACCOUNT_MODULE}::`),
    );
  }
  return false;
}

export function getTransactionCounterparty(
  transaction: Types.Transaction,
): TransactionCounterparty | undefined {
  if (transaction.type !== TransactionTypeName.User) {
    return undefined;
  }

  const payload = extractDisplayableEntryFunctionPayload(transaction);
  if (!payload) return undefined;

  // Coin transfers: receiver is the first argument
  const isCoinTransfer =
    payload.function === "0x1::coin::transfer" ||
    payload.function === "0x1::aptos_account::transfer_coins" ||
    payload.function === "0x1::aptos_account::transfer" ||
    payload.function === "0x1::aptos_account::fungible_transfer_only"; // rare

  // Object and FA transfers: receiver is the second argument
  const isObjectTransfer =
    payload.function === "0x1::object::transfer" ||
    payload.function === "0x1::object::transfer_call" ||
    payload.function === "0x1::aptos_account::transfer_fungible_assets" ||
    payload.function === "0x1::primary_fungible_store::transfer";

  // Store-to-store FA transfers: arguments are (from_store, to_store, amount).
  // The receiver is the owner of the destination store, resolved from changes.
  const isStoreTransfer =
    payload.function === "0x1::fungible_asset::transfer" ||
    payload.function === "0x1::dispatchable_fungible_asset::transfer";

  // Batch FA transfer: arguments are (metadata, recipients[], amounts[]).
  // Only resolve to a single receiver when there is exactly one recipient.
  const isBatchFATransfer =
    payload.function === "0x1::aptos_account::batch_transfer_fungible_assets";

  const isTokenV2MintSoulbound =
    payload.function === "0x4::aptos_token::mint_soul_bound";

  if (isCoinTransfer && payload.arguments.length >= 1) {
    const arg = payload.arguments[0];
    const standardized =
      typeof arg === "string" ? tryStandardizeAddress(arg) : undefined;
    return {
      address: standardized ?? String(arg),
      role: "receiver",
    };
  }

  if (isObjectTransfer && payload.arguments.length >= 2) {
    const arg = payload.arguments[1];
    const standardized =
      typeof arg === "string" ? tryStandardizeAddress(arg) : undefined;
    return {
      address: standardized ?? String(arg),
      role: "receiver",
    };
  }

  if (isStoreTransfer && payload.arguments.length >= 3) {
    const toStoreArg = payload.arguments[1];
    const toStoreAddr =
      typeof toStoreArg === "object" &&
      toStoreArg !== null &&
      "inner" in toStoreArg
        ? (toStoreArg as {inner: string}).inner
        : String(toStoreArg);
    const owner = resolveStoreOwner(transaction, toStoreAddr);
    if (owner) {
      return {
        address: tryStandardizeAddress(owner) ?? owner,
        role: "receiver",
      };
    }
  }

  if (isBatchFATransfer && payload.arguments.length >= 2) {
    const recipients = payload.arguments[1];
    if (Array.isArray(recipients) && recipients.length === 1) {
      const addr = String(recipients[0]);
      return {
        address: tryStandardizeAddress(addr) ?? addr,
        role: "receiver",
      };
    }
  }

  if (isTokenV2MintSoulbound && payload.arguments.length >= 8) {
    const arg = payload.arguments[7];
    const standardized =
      typeof arg === "string" ? tryStandardizeAddress(arg) : undefined;
    return {
      address: standardized ?? String(arg),
      role: "receiver",
    };
  }

  const smartContractAddr = standardizeAddress(payload.function.split("::")[0]);
  return {
    address: smartContractAddr,
    role: "smartContract",
  };
}

type ChangeData = {
  coin: {value: string};
  deposit_events: {
    guid: {
      id: {
        addr: string;
        creation_num: string;
      };
    };
  };
  withdraw_events: {
    guid: {
      id: {
        addr: string;
        creation_num: string;
      };
    };
  };
};

export type BalanceChange = {
  address: string;
  amount: bigint;
  type: string;
  asset: {
    decimals: number;
    symbol: string;
    type: string;
    id: string;
  };
  known: boolean;
  isBanned?: boolean;
  logoUrl?: string;
  isInPanoraTokenList?: boolean;
};

type FAEvent = {
  type:
    | "0x1::fungible_asset::DepositEvent"
    | "0x1::fungible_asset::WithdrawEvent";
  sequence_number: string;
  guid: {
    account_address: string;
    creation_number: string;
  };
  data: {
    amount: string;
    store: string;
  };
};

function getAptBalanceChangeMap(transaction: Types.Transaction) {
  const events: Types.Event[] =
    "events" in transaction ? transaction.events : [];

  // Get all FA stores
  // TODO: cache or something?
  const changesByAddress: Record<string, Types.WriteSetChange[]> = {};

  if ("changes" in transaction) {
    for (const change of transaction.changes) {
      if (
        change.type === "write_resource" ||
        change.type === "create_resource"
      ) {
        // Now this is tricky, we need to keep track of resources by address, only counting stores and objects
        const changeWithData = change as {
          address: string;
          data: {type: string};
        };
        switch (changeWithData.data.type) {
          case "0x1::object::ObjectCore":
          case "0x1::fungible_asset::FungibleStore": {
            const addr = tryStandardizeAddress(changeWithData.address);
            if (!addr) {
              break;
            }
            if (changesByAddress[addr] === undefined) {
              changesByAddress[addr] = [];
            }

            changesByAddress[addr].push(change);
            break;
          }
        }
      }
    }
  }

  return events.reduce(
    (
      balanceMap: {
        [key: string]: {
          amountAfter: string;
          amount: bigint;
        };
      },
      event: Types.Event,
    ) => {
      const addr = tryStandardizeAddress(event.guid.account_address);
      if (!addr) {
        return balanceMap;
      }
      switch (event.type) {
        case "0x1::coin::DepositEvent":
        case "0x1::coin::WithdrawEvent":
          // deposit and withdraw events could be other coins
          // here we only care about APT events
          if (isAptEvent(event, transaction)) {
            if (!balanceMap[addr]) {
              balanceMap[addr] = {amount: BigInt(0), amountAfter: ""};
            }

            const amount = BigInt(event.data.amount);

            if (event.type === "0x1::coin::DepositEvent") {
              balanceMap[addr].amount += amount;
            } else {
              balanceMap[addr].amount -= amount;
            }
          }
          break;
        case "0x1::fungible_asset::Deposit":
        case "0x1::fungible_asset::Withdraw": {
          // TODO: Should probably only count primary stores
          // Here we have to lookup the store in the resources
          // to determine if the event is for APT or some other coin
          const faEvent = event as FAEvent;
          const store = tryStandardizeAddress(faEvent.data.store);
          // Let's skip it if the address doesn't parse
          if (!store) {
            return balanceMap;
          }

          // Lookup the store info
          const changes = changesByAddress[store];
          // It should have something, otherwise... this is an issue, but we'll skip
          if (!changes || changes.length === 0) {
            return balanceMap;
          }

          // Determine the asset, and see if it's 0xA (I know a lot of work for this)
          const faStore = changes.find((change) => {
            const changeWithData = change as {
              type: string;
              data: {type: string};
            };
            return (
              changeWithData.data.type === "0x1::fungible_asset::FungibleStore"
            );
          });

          // If no FA store, also an issue, but we'll skip
          if (!faStore) {
            return balanceMap;
          }

          const faStoreData = faStore as unknown as FungibleStoreResource;

          // TODO: Probably compare with AccountAddress
          // This is not APT, so skip
          if (faStoreData.data.data.metadata.inner !== "0xa") {
            return balanceMap;
          }

          // Find the owner
          const object = changes.find((change) => {
            const changeWithData = change as {
              type: string;
              data: {type: string};
            };
            return changeWithData.data.type === "0x1::object::ObjectCore";
          });

          // If no Object, we also... have an issue but skip
          if (!object) {
            return balanceMap;
          }

          const objectData = object as unknown as ObjectCoreResource;
          const balanceOwner = tryStandardizeAddress(
            objectData.data.data.owner,
          );
          if (!balanceOwner) {
            return balanceMap;
          }

          // Finally add the balance
          const amount = BigInt(event.data.amount);

          if (balanceMap[balanceOwner] === undefined) {
            balanceMap[balanceOwner] = {amount: BigInt(0), amountAfter: ""};
          }

          if (event.type === "0x1::fungible_asset::Deposit") {
            balanceMap[balanceOwner].amount += amount;
          } else {
            balanceMap[balanceOwner].amount -= amount;
          }
          break;
        }
      }
      return balanceMap;
    },
    {},
  );
}

function getAptChangeData(
  change: Types.WriteSetChange,
): ChangeData | undefined {
  if (
    "address" in change &&
    "data" in change &&
    "type" in change.data &&
    change.data.type === "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>" &&
    "data" in change.data
  ) {
    // Use structuredClone for better performance than JSON.parse(JSON.stringify())
    return structuredClone(change.data.data) as ChangeData;
  } else {
    return undefined;
  }
}

function isAptEvent(event: Types.Event, transaction: Types.Transaction) {
  const changes: Types.WriteSetChange[] =
    "changes" in transaction ? transaction.changes : [];

  const aptEventChange = changes.filter((change) => {
    if (
      "address" in change &&
      change.address &&
      tryStandardizeAddress(change.address) ===
        tryStandardizeAddress(event.guid.account_address)
    ) {
      const data = getAptChangeData(change);
      if (data !== undefined) {
        const eventCreationNum = event.guid.creation_number;
        let changeCreationNum: string | undefined;
        if (event.type === "0x1::coin::DepositEvent") {
          changeCreationNum = data.deposit_events.guid.id.creation_num;
        } else if (event.type === "0x1::coin::WithdrawEvent") {
          changeCreationNum = data.withdraw_events.guid.id.creation_num;
        }
        if (eventCreationNum === changeCreationNum) {
          return true;
        }
      }
    }
    return false;
  });

  return aptEventChange.length > 0;
}

interface TransactionResponse {
  fungible_asset_activities: Array<FungibleAssetActivity>;
}

export interface FungibleAssetActivity {
  amount: number;
  entry_function_id_str: string;
  gas_fee_payer_address?: string;
  is_frozen?: boolean;
  asset_type: string;
  event_index: number;
  owner_address: string;
  transaction_timestamp: string;
  transaction_version: number;
  type: string;
  storage_refund_amount: number;
  metadata: {
    asset_type: string;
    decimals: number;
    symbol: string;
  };
}

// `transaction_version` is `bigint` in the indexer schema. Declaring `$txn_version` as
// `String` makes Hasura reject the query, so the Balance Change tab stays empty.
export const TRANSACTION_BALANCE_CHANGES_QUERY = `
  query TransactionQuery($txn_version: bigint!) {
    fungible_asset_activities(
      where: {transaction_version: {_eq: $txn_version}}
    ) {
      amount
      entry_function_id_str
      gas_fee_payer_address
      is_frozen
      asset_type
      event_index
      owner_address
      transaction_timestamp
      transaction_version
      type
      storage_refund_amount
      metadata {
        asset_type
        decimals
        symbol
      }
    }
  }
`;

export function useTransactionBalanceChanges(txn_version: string) {
  const client = useSdkV2Client();
  const networkValue = useNetworkValue();
  const {isLoading, error, data} = useQuery({
    queryKey: ["transactionBalanceChanges", txn_version, networkValue],
    queryFn: () =>
      client.queryIndexer<TransactionResponse>({
        query: {
          query: TRANSACTION_BALANCE_CHANGES_QUERY,
          variables: {txn_version},
        },
      }),
    enabled: !!txn_version,
    // Committed transaction balance changes are immutable
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  return {
    isLoading,
    error,
    data,
  };
}

export function getCoinBalanceChangeForAccount(
  transaction: Types.Transaction,
  address: string,
): bigint {
  const accountToBalance = getAptBalanceChangeMap(transaction);
  const standardizedAddress = tryStandardizeAddress(address);
  const lookupAddress = standardizedAddress ?? address;

  if (Object.hasOwn(accountToBalance, lookupAddress)) {
    return accountToBalance[lookupAddress].amount;
  }

  // Account has no direct coin/FA balance changes.
  // Check if it participated in the transaction via write set changes.
  // If so, calculate the "unaccounted" coin flow: the net APT that moved
  // through non-coin mechanisms (e.g., staking to a delegation pool).
  if ("changes" in transaction) {
    const involvedViaChanges = transaction.changes.some((change) => {
      if ("address" in change) {
        const changeAddr = tryStandardizeAddress(
          (change as {address: string}).address,
        );
        return changeAddr === lookupAddress;
      }
      return false;
    });

    if (involvedViaChanges) {
      const netCoinFlow = Object.values(accountToBalance).reduce(
        (sum, entry) => sum + entry.amount,
        BigInt(0),
      );
      // A negative net flow means more APT was withdrawn than deposited
      // via coin events — the difference went to this account through
      // other mechanisms (e.g., staked). A positive net flow means this
      // account sent APT out (e.g., unstaking withdrawal to delegator).
      if (netCoinFlow !== BigInt(0)) {
        return -netCoinFlow;
      }
    }
  }

  return BigInt(0);
}

export function getTransactionAmount(
  transaction: Types.Transaction,
): bigint | undefined {
  if (transaction.type !== TransactionTypeName.User) {
    return undefined;
  }

  const accountToBalance = getAptBalanceChangeMap(transaction);

  const [totalDepositAmount, totalWithdrawAmount] = Object.values(
    accountToBalance,
  ).reduce(
    ([totalDepositAmount, totalWithdrawAmount]: bigint[], value) => {
      if (value.amount > 0) {
        totalDepositAmount += value.amount;
      }
      if (value.amount < 0) {
        totalWithdrawAmount -= value.amount;
      }
      return [totalDepositAmount, totalWithdrawAmount];
    },
    [BigInt(0), BigInt(0)],
  );

  return totalDepositAmount > totalWithdrawAmount
    ? totalDepositAmount
    : totalWithdrawAmount;
}

// --- Shared helpers for parsing balance changes from raw events ---

function findHardCodedCoin(
  networkName: NetworkName,
  asset_type: string,
): CoinDescription | undefined {
  const hardCoded = getHardCodedCoins(networkName);
  const standardized = tryStandardizeAddress(asset_type);
  if (standardized && hardCoded[standardized]) {
    return hardCoded[standardized];
  }
  if (asset_type.includes("::") && hardCoded[asset_type]) {
    return hardCoded[asset_type];
  }
  for (const coin of Object.values(hardCoded)) {
    if (
      standardized &&
      coin.faAddress &&
      tryStandardizeAddress(coin.faAddress) === standardized
    ) {
      return coin;
    }
    if (coin.tokenAddress === asset_type) {
      return coin;
    }
  }
  return undefined;
}

export function findCoinData(
  coinData: CoinDescription[] | undefined,
  asset_type: string,
  networkName?: NetworkName,
): CoinDescription | undefined {
  if (!asset_type) {
    return undefined;
  }
  let entry: CoinDescription | undefined;
  if (coinData) {
    const coinType = asset_type.includes("::") ? asset_type : undefined;
    const faAddress = asset_type && tryStandardizeAddress(asset_type);
    entry = coinData.find((c) => {
      const isMatchingFa =
        faAddress &&
        c.faAddress &&
        tryStandardizeAddress(faAddress) === tryStandardizeAddress(c.faAddress);
      const isMatchingCoin =
        coinType && c.tokenAddress && c.tokenAddress === coinType;
      return isMatchingCoin || isMatchingFa;
    });
  }
  if (entry) {
    return entry;
  }
  if (networkName) {
    return findHardCodedCoin(networkName, asset_type);
  }
  return undefined;
}

type FungibleStoreChangeData = {
  type: string;
  data?: {
    type?: string;
    data?: {
      metadata?: {inner: string};
    };
  };
};

type ObjectCoreChangeData = {
  type: string;
  data?: {
    type?: string;
    data?: {
      owner?: string;
    };
  };
};

function isAptCoinEvent(
  event: Types.Event,
  transaction: Types.Transaction,
): boolean {
  const txnChanges: Types.WriteSetChange[] =
    "changes" in transaction ? transaction.changes : [];

  return txnChanges.some((change) => {
    if (
      "address" in change &&
      change.address &&
      tryStandardizeAddress(change.address) ===
        tryStandardizeAddress(event.guid.account_address) &&
      "data" in change &&
      change.data &&
      "type" in change.data &&
      change.data.type === "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>"
    ) {
      const data = change.data as {
        data?: {
          deposit_events?: {guid: {id: {creation_num: string}}};
          withdraw_events?: {guid: {id: {creation_num: string}}};
        };
      };
      if (data.data) {
        const eventCreationNum = event.guid.creation_number;
        if (event.type === "0x1::coin::DepositEvent") {
          return (
            data.data.deposit_events?.guid.id.creation_num === eventCreationNum
          );
        } else if (event.type === "0x1::coin::WithdrawEvent") {
          return (
            data.data.withdraw_events?.guid.id.creation_num === eventCreationNum
          );
        }
      }
    }
    return false;
  });
}

export function parseRawEventsForBalanceChanges(
  transaction: Types.Transaction,
  coinData: CoinDescription[] | undefined,
  networkName?: NetworkName,
): BalanceChange[] {
  if (!("events" in transaction)) {
    return [];
  }

  const events = transaction.events;
  const changes: BalanceChange[] = [];

  const changesByAddress: Record<string, Types.WriteSetChange[]> = {};
  if ("changes" in transaction) {
    for (const change of transaction.changes) {
      if (
        (change.type === "write_resource" ||
          change.type === "create_resource") &&
        "address" in change
      ) {
        const addr = tryStandardizeAddress(change.address);
        if (addr) {
          if (!changesByAddress[addr]) {
            changesByAddress[addr] = [];
          }
          changesByAddress[addr].push(change);
        }
      }
    }
  }

  for (const event of events) {
    if (
      event.type === "0x1::fungible_asset::Deposit" ||
      event.type === "0x1::fungible_asset::Withdraw"
    ) {
      const data = event.data as {
        store: string;
        amount: string;
      };

      const storeAddress = tryStandardizeAddress(data.store);
      if (!storeAddress) continue;

      const isDeposit = event.type === "0x1::fungible_asset::Deposit";
      const amount = BigInt(data.amount);

      const storeChanges = changesByAddress[storeAddress] ?? [];

      let assetType = storeAddress;
      const faStoreChange = storeChanges.find((change) => {
        const changeData = change as FungibleStoreChangeData;
        return changeData.data?.type === "0x1::fungible_asset::FungibleStore";
      });

      if (faStoreChange) {
        const faData = faStoreChange as FungibleStoreChangeData;
        if (faData.data?.data?.metadata?.inner) {
          assetType =
            tryStandardizeAddress(faData.data.data.metadata.inner) || assetType;
        }
      }

      let ownerAddress = storeAddress;
      const objectCoreChange = storeChanges.find((change) => {
        const changeData = change as ObjectCoreChangeData;
        return changeData.data?.type === "0x1::object::ObjectCore";
      });

      if (objectCoreChange) {
        const objData = objectCoreChange as ObjectCoreChangeData;
        if (objData.data?.data?.owner) {
          ownerAddress =
            tryStandardizeAddress(objData.data.data.owner) || ownerAddress;
        }
      }

      const entry = findCoinData(coinData, assetType, networkName);
      const assetId = entry?.faAddress ?? entry?.tokenAddress ?? assetType;

      changes.push({
        address: ownerAddress,
        amount: isDeposit ? amount : -amount,
        type: isDeposit ? "Deposit" : "Withdraw",
        asset: {
          decimals: entry?.decimals ?? 8,
          symbol: entry?.symbol ?? "FA",
          type: "v2",
          id: assetId,
        },
        known: entry !== undefined,
        isInPanoraTokenList: entry?.isInPanoraTokenList,
        isBanned: entry?.isBanned,
        logoUrl: entry?.logoUrl,
      });
    }

    if (
      event.type === "0x1::coin::DepositEvent" ||
      event.type === "0x1::coin::WithdrawEvent"
    ) {
      if (!isAptCoinEvent(event, transaction)) {
        continue;
      }

      const data = event.data as {amount: string};
      const isDeposit = event.type === "0x1::coin::DepositEvent";
      const amount = BigInt(data.amount);
      const address = tryStandardizeAddress(event.guid.account_address);

      if (!address) continue;

      changes.push({
        address,
        amount: isDeposit ? amount : -amount,
        type: isDeposit ? "Deposit" : "Withdraw",
        asset: {
          decimals: 8,
          symbol: "APT",
          type: "v1",
          id: "0x1::aptos_coin::AptosCoin",
        },
        known: true,
        isInPanoraTokenList: true,
        isBanned: false,
        logoUrl: "https://assets.panora.exchange/tokens/aptos/APT.svg",
      });
    }
  }

  return changes;
}

/**
 * Convert non-gas `fungible_asset_activities` rows from a batched indexer query
 * into the same `BalanceChange[]` shape produced by `parseRawEventsForBalanceChanges`
 * so `TokenTransferDisplay` renders verified token transfers without fetching
 * fullnode REST events/changes per row.
 */
export function parseIndexerActivitiesForBalanceChanges(
  activities: readonly IndexerTransferActivity[],
  coinData: CoinDescription[] | undefined,
  networkName?: NetworkName,
): BalanceChange[] {
  const changes: BalanceChange[] = [];

  for (const activity of activities) {
    const activityType = activity.type ?? "";
    const isDeposit = /Deposit(?:Event)?$/i.test(activityType);
    const isWithdraw = !isDeposit && /Withdraw(?:Event)?$/i.test(activityType);
    if (!isDeposit && !isWithdraw) {
      continue;
    }

    const ownerAddress = tryStandardizeAddress(activity.owner_address ?? "");
    if (!ownerAddress) {
      continue;
    }

    const rawAmount = toBigIntOrNull(activity.amount);
    if (rawAmount === null) {
      continue;
    }

    const assetType = activity.asset_type?.trim();
    if (!assetType) {
      continue;
    }

    const entry = findCoinData(coinData, assetType, networkName);
    const rawId = entry?.faAddress ?? entry?.tokenAddress ?? assetType;
    const assetId = rawId.includes("::")
      ? rawId
      : (tryStandardizeAddress(rawId) ?? rawId);

    changes.push({
      address: ownerAddress,
      amount: isDeposit ? rawAmount : -rawAmount,
      type: isDeposit ? "Deposit" : "Withdraw",
      asset: {
        decimals: entry?.decimals ?? activity.metadata?.decimals ?? 8,
        symbol: entry?.symbol ?? activity.metadata?.symbol ?? "FA",
        type: assetType.includes("::") ? "v1" : "v2",
        id: assetId,
      },
      known: entry !== undefined,
      isInPanoraTokenList: entry?.isInPanoraTokenList,
      isBanned: entry?.isBanned,
      logoUrl: entry?.logoUrl,
    });
  }

  return changes;
}
