// Covers FEAT-TXLIST-003 / FEAT-ACCOUNT-006 / FEAT-TXN-017 — batched indexer summaries for UserTransactionsTable
import {Network} from "@aptos-labs/ts-sdk";
import {describe, expect, it, vi} from "vitest";
import {parseIndexerActivitiesForBalanceChanges} from "../../pages/Transaction/utils";
import {getTransactionPostQuantumInfo} from "../../utils/postQuantumSignature";
import {
  buildUserTransactionSummariesQuery,
  buildUserTransactionSummariesVariables,
  chunkVersions,
  fetchUserTransactionSummaries,
  INDEXER_SUMMARY_ROW_LIMIT,
  mapUserTransactionSummariesResult,
  TRANSFER_ACTIVITIES_CHUNK_SIZE,
  toBigIntOrNull,
  userTransactionSummariesQueryOptions,
} from "./useGetUserTransactionSummaries";

const SENDER =
  "0x0000000000000000000000000000000000000000000000000000000000000aaa";
const RECEIVER =
  "0x0000000000000000000000000000000000000000000000000000000000000bbb";
const RECEIVER_2 =
  "0x0000000000000000000000000000000000000000000000000000000000000ccc";
const FEE_PAYER =
  "0x0000000000000000000000000000000000000000000000000000000000000fff";
const DEX_CONTRACT =
  "0x0000000000000000000000000000000000000000000000000000000000000d3c";
const APT_FA =
  "0x000000000000000000000000000000000000000000000000000000000000000a";

function makeUserRow(
  overrides: Partial<{
    version: number;
    sender: string;
    sequence_number: number;
    max_gas_amount: number;
    gas_unit_price: number;
    expiration_timestamp_secs: string;
    timestamp: string;
    entry_function_id_str: string | null;
    parent_signature_type: string | null;
  }> = {},
) {
  return {
    version: 1000,
    sender: SENDER,
    sequence_number: 5,
    max_gas_amount: 2000,
    gas_unit_price: 100,
    expiration_timestamp_secs: "2026-01-01T00:01:00",
    timestamp: "2026-01-01T00:00:00.123456",
    entry_function_id_str: `${DEX_CONTRACT}::router::swap`,
    parent_signature_type: "ed25519_signature",
    ...overrides,
  };
}

describe("toBigIntOrNull", () => {
  it("parses bigint, integer numbers, integer strings, and PostgreSQL whole decimals", () => {
    expect(toBigIntOrNull(42n)).toBe(42n);
    expect(toBigIntOrNull(57400)).toBe(57400n);
    expect(toBigIntOrNull("57400")).toBe(57400n);
    expect(toBigIntOrNull("57400.00")).toBe(57400n);
    expect(toBigIntOrNull("-10")).toBe(-10n);
  });

  it("returns null for non-integer, fractional, empty, or NaN values", () => {
    expect(toBigIntOrNull(1.5)).toBeNull();
    expect(toBigIntOrNull(Number.NaN)).toBeNull();
    expect(toBigIntOrNull("12.34")).toBeNull();
    expect(toBigIntOrNull("")).toBeNull();
    expect(toBigIntOrNull(null)).toBeNull();
    expect(toBigIntOrNull(undefined)).toBeNull();
  });
});

describe("chunkVersions & query builder", () => {
  it("splits 25 versions into 3 chunks of 10/10/5 inside a single batched GraphQL query", () => {
    const versions = Array.from({length: 25}, (_, i) => 1000 - i);
    const chunks = chunkVersions(versions, TRANSFER_ACTIVITIES_CHUNK_SIZE);
    expect(chunks.map((c) => c.length)).toEqual([10, 10, 5]);

    const {query, variables} = buildUserTransactionSummariesVariables([
      ...versions,
      1000, // duplicate should be deduped
    ]);
    expect(variables.versions).toHaveLength(25);
    expect(variables.t0Versions).toHaveLength(10);
    expect(variables.t1Versions).toHaveLength(10);
    expect(variables.t2Versions).toHaveLength(5);

    expect(query).toContain(
      "user_transactions(where: {version: {_in: $versions}})",
    );
    expect(query).toContain(
      "block_metadata_transactions(where: {version: {_in: $versions}})",
    );
    expect(query).toContain(
      "signatures(\n    where: {transaction_version: {_in: $versions}}",
    );
    expect(query).toContain("gas_activities: fungible_asset_activities");
    expect(query).toContain("t0: fungible_asset_activities");
    expect(query).toContain("t1: fungible_asset_activities");
    expect(query).toContain("t2: fungible_asset_activities");
    expect(buildUserTransactionSummariesQuery(1)).not.toContain("t1:");
  });
});

describe("mapUserTransactionSummariesResult", () => {
  it("maps smart-contract user transactions with FeeStatement net gas and storage refund", () => {
    const summaries = mapUserTransactionSummariesResult([1000], {
      user_transactions: [makeUserRow({version: 1000, gas_unit_price: 100})],
      block_metadata_transactions: [],
      signatures: [
        {
          transaction_version: 1000,
          type: "ed25519_signature",
          signer: SENDER,
          is_sender_primary: true,
        },
      ],
      gas_activities: [
        {
          transaction_version: 1000,
          amount: "57400",
          is_gas_fee: true,
          is_transaction_success: true,
          gas_fee_payer_address: null,
          storage_refund_amount: "40000",
        },
      ],
      t0: [
        {
          transaction_version: 1000,
          amount: "100000000",
          asset_type: APT_FA,
          owner_address: SENDER,
          type: "0x1::fungible_asset::Withdraw",
          event_index: 1,
          metadata: {asset_type: APT_FA, decimals: 8, symbol: "APT"},
        },
      ],
    });

    const summary = summaries.get(1000);
    expect(summary).toBeDefined();
    expect(summary?.counterparty).toEqual({
      address: DEX_CONTRACT,
      role: "smartContract",
    });
    expect(summary?.transferActivities).toHaveLength(1);

    const txn = summary?.transaction;
    expect(txn?.type).toBe("user_transaction");
    if (txn?.type === "user_transaction") {
      expect(txn.version).toBe("1000");
      expect(txn.sender).toBe(SENDER);
      expect(txn.success).toBe(true);
      expect(txn.gas_used).toBe("574");
      expect(txn.gas_unit_price).toBe("100");
      expect(txn.events).toHaveLength(1);
      expect(txn.events[0]).toMatchObject({
        type: "0x1::transaction_fee::FeeStatement",
        data: {
          total_charge_gas_units: "574",
          storage_fee_refund_octas: "40000",
        },
      });
    }
  });

  it("maps failed smart-contract user transactions with success=false", () => {
    const summaries = mapUserTransactionSummariesResult([1001], {
      user_transactions: [makeUserRow({version: 1001})],
      block_metadata_transactions: [],
      signatures: [],
      gas_activities: [
        {
          transaction_version: 1001,
          amount: 10000,
          is_gas_fee: true,
          is_transaction_success: false,
          storage_refund_amount: 0,
        },
      ],
      t0: [],
    });

    const txn = summaries.get(1001)?.transaction;
    expect(txn?.type).toBe("user_transaction");
    if (txn?.type === "user_transaction") {
      expect(txn.success).toBe(false);
      expect(txn.vm_status).toBe("Execution failed");
      expect(txn.gas_used).toBe("100");
    }
  });

  it("resolves receiver counterparty for coin, FA, and single-recipient batch transfers", () => {
    const summaries = mapUserTransactionSummariesResult(
      [2001, 2002, 2003, 2004],
      {
        user_transactions: [
          makeUserRow({
            version: 2001,
            entry_function_id_str: "0x1::aptos_account::transfer",
          }),
          makeUserRow({
            version: 2002,
            entry_function_id_str: "0x1::primary_fungible_store::transfer",
          }),
          makeUserRow({
            version: 2003,
            entry_function_id_str:
              "0x1::aptos_account::batch_transfer_fungible_assets",
          }),
          makeUserRow({
            version: 2004,
            entry_function_id_str:
              "0x1::aptos_account::batch_transfer_fungible_assets",
          }),
        ],
        block_metadata_transactions: [],
        signatures: [],
        gas_activities: [2001, 2002, 2003, 2004].map((v) => ({
          transaction_version: v,
          amount: 500,
          is_gas_fee: true,
          is_transaction_success: true,
          storage_refund_amount: 0,
        })),
        t0: [
          {
            transaction_version: 2001,
            amount: "50000000",
            asset_type: APT_FA,
            owner_address: SENDER,
            type: "0x1::fungible_asset::Withdraw",
            event_index: 0,
          },
          {
            transaction_version: 2001,
            amount: "50000000",
            asset_type: APT_FA,
            owner_address: RECEIVER,
            type: "0x1::fungible_asset::Deposit",
            event_index: 1,
          },
          {
            transaction_version: 2002,
            amount: "100",
            asset_type: APT_FA,
            owner_address: RECEIVER,
            type: "0x1::fungible_asset::Deposit",
            event_index: 1,
          },
          {
            transaction_version: 2003,
            amount: "100",
            asset_type: APT_FA,
            owner_address: RECEIVER,
            type: "0x1::fungible_asset::Deposit",
            event_index: 1,
          },
          {
            transaction_version: 2004,
            amount: "100",
            asset_type: APT_FA,
            owner_address: RECEIVER,
            type: "0x1::fungible_asset::Deposit",
            event_index: 1,
          },
          {
            transaction_version: 2004,
            amount: "200",
            asset_type: APT_FA,
            owner_address: RECEIVER_2,
            type: "0x1::fungible_asset::Deposit",
            event_index: 2,
          },
        ],
      },
    );

    expect(summaries.get(2001)?.counterparty).toEqual({
      address: RECEIVER,
      role: "receiver",
    });
    expect(summaries.get(2002)?.counterparty).toEqual({
      address: RECEIVER,
      role: "receiver",
    });
    expect(summaries.get(2003)?.counterparty).toEqual({
      address: RECEIVER,
      role: "receiver",
    });
    expect(summaries.get(2004)?.counterparty).toEqual({
      address:
        "0x0000000000000000000000000000000000000000000000000000000000000001",
      role: "smartContract",
    });
  });

  it("preserves Post-Quantum signature metadata across single, multi-agent, fee-payer, and MultiKey signers", () => {
    const summaries = mapUserTransactionSummariesResult(
      [3001, 3002, 3003, 3004],
      {
        user_transactions: [
          makeUserRow({
            version: 3001,
            parent_signature_type: "single_sender",
          }),
          makeUserRow({
            version: 3002,
            parent_signature_type: "multi_agent_signature",
          }),
          makeUserRow({
            version: 3003,
            parent_signature_type: "fee_payer_signature",
          }),
          makeUserRow({
            version: 3004,
            parent_signature_type: "single_sender",
          }),
        ],
        block_metadata_transactions: [],
        signatures: [
          // 3001: SingleKey SLH-DSA-SHA2-128s
          {
            transaction_version: 3001,
            type: "single_key_signature",
            signer: SENDER,
            is_sender_primary: true,
            public_key_type: "slh_dsa_sha2_128s",
            any_signature_type: "slh_dsa_sha2_128s",
          },
          // 3002: Multi-agent with Ed25519 sender + ML-DSA-44 secondary signer
          {
            transaction_version: 3002,
            type: "ed25519_signature",
            signer: SENDER,
            is_sender_primary: true,
          },
          {
            transaction_version: 3002,
            type: "single_key_signature",
            signer: RECEIVER,
            is_sender_primary: false,
            public_key_type: "ml_dsa_44",
            any_signature_type: "ml_dsa_44",
          },
          // 3003: Fee-payer where fee payer is PQ
          {
            transaction_version: 3003,
            type: "ed25519_signature",
            signer: SENDER,
            is_sender_primary: true,
          },
          {
            transaction_version: 3003,
            type: "single_key_signature",
            signer: FEE_PAYER,
            is_sender_primary: false,
            public_key_type: "slh_dsa_sha2_128s",
            any_signature_type: "slh_dsa_sha2_128s",
          },
          // 3004: MultiKey sender with Ed25519 + ML-DSA-44
          {
            transaction_version: 3004,
            type: "multi_key_signature",
            signer: SENDER,
            is_sender_primary: true,
            public_key_type: "ed25519",
            any_signature_type: "ed25519",
          },
          {
            transaction_version: 3004,
            type: "multi_key_signature",
            signer: SENDER,
            is_sender_primary: true,
            public_key_type: "ml_dsa_44",
            any_signature_type: "ml_dsa_44",
          },
        ],
        gas_activities: [
          {
            transaction_version: 3001,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
          {
            transaction_version: 3002,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
          {
            transaction_version: 3003,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
            gas_fee_payer_address: FEE_PAYER,
          },
          {
            transaction_version: 3004,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
        ],
        t0: [],
      },
    );

    const pq1 = getTransactionPostQuantumInfo(summaries.get(3001)?.transaction);
    expect(pq1).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa_sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });

    const pq2 = getTransactionPostQuantumInfo(summaries.get(3002)?.transaction);
    expect(pq2).toEqual({
      schemes: ["ML-DSA-44"],
      rawTypes: ["ml_dsa_44"],
      signerRoles: ["secondary_signer"],
      allSignersPostQuantum: false,
    });

    const pq3 = getTransactionPostQuantumInfo(summaries.get(3003)?.transaction);
    expect(pq3).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa_sha2_128s"],
      signerRoles: ["fee_payer"],
      allSignersPostQuantum: false,
    });

    const pq4 = getTransactionPostQuantumInfo(summaries.get(3004)?.transaction);
    expect(pq4).toEqual({
      schemes: ["ML-DSA-44"],
      rawTypes: ["ml_dsa_44"],
      signerRoles: ["sender"],
      allSignersPostQuantum: false,
    });
  });

  it("maps block_metadata_transactions directly", () => {
    const summaries = mapUserTransactionSummariesResult([50], {
      user_transactions: [],
      block_metadata_transactions: [
        {
          version: 50,
          block_height: 10,
          id: "0xabc",
          epoch: 1,
          round: 2,
          proposer: SENDER,
          timestamp: "2026-01-01T00:00:00.000000",
        },
      ],
      signatures: [],
      gas_activities: [],
      t0: [],
    });

    const summary = summaries.get(50);
    expect(summary?.transaction.type).toBe("block_metadata_transaction");
    expect(summary?.transferActivities).toEqual([]);
  });

  it("omits rows requiring fullnode REST fallback so no column degrades", () => {
    const summaries = mapUserTransactionSummariesResult(
      [4001, 4002, 4003, 4004, 4005, 4006, 4007],
      {
        user_transactions: [
          // 4001: null entry_function_id_str (script/faucet/multisig/encrypted)
          makeUserRow({version: 4001, entry_function_id_str: null}),
          // 4002: missing gas_activities row
          makeUserRow({version: 4002}),
          // 4003: non-FA object transfer
          makeUserRow({
            version: 4003,
            entry_function_id_str: "0x1::object::transfer",
          }),
          // 4004: failed coin transfer (no deposit event to resolve receiver)
          makeUserRow({
            version: 4004,
            entry_function_id_str: "0x1::aptos_account::transfer",
          }),
          // 4005: coin transfer with >1 distinct deposit owners (ambiguous receiver)
          makeUserRow({
            version: 4005,
            entry_function_id_str: "0x1::coin::transfer",
          }),
          // 4006: gas_unit_price=0 with non-zero fee
          makeUserRow({version: 4006, gas_unit_price: 0}),
          // 4007: valid control row
          makeUserRow({version: 4007}),
        ],
        block_metadata_transactions: [],
        signatures: [],
        gas_activities: [
          {
            transaction_version: 4001,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
          // 4002 intentionally omitted
          {
            transaction_version: 4003,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
          {
            transaction_version: 4004,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: false,
          },
          {
            transaction_version: 4005,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
          {
            transaction_version: 4006,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
          {
            transaction_version: 4007,
            amount: 100,
            is_gas_fee: true,
            is_transaction_success: true,
          },
        ],
        t0: [
          {
            transaction_version: 4005,
            amount: "10",
            asset_type: APT_FA,
            owner_address: RECEIVER,
            type: "0x1::fungible_asset::Deposit",
          },
          {
            transaction_version: 4005,
            amount: "10",
            asset_type: APT_FA,
            owner_address: RECEIVER_2,
            type: "0x1::fungible_asset::Deposit",
          },
        ],
      },
    );

    expect(summaries.has(4001)).toBe(false);
    expect(summaries.has(4002)).toBe(false);
    expect(summaries.has(4003)).toBe(false);
    expect(summaries.has(4004)).toBe(false);
    expect(summaries.has(4005)).toBe(false);
    expect(summaries.has(4006)).toBe(false);
    expect(summaries.has(4007)).toBe(true);
  });

  it("marks versions <= minVersion in a saturated 100-row transfer chunk for REST fallback while keeping higher versions", () => {
    const saturatedRows = [
      // Version 5003 has 2 rows (strictly > minReturned 5002 -> complete!)
      {
        transaction_version: 5003,
        amount: "1",
        asset_type: APT_FA,
        owner_address: RECEIVER,
        type: "0x1::fungible_asset::Deposit",
      },
      {
        transaction_version: 5003,
        amount: "1",
        asset_type: APT_FA,
        owner_address: SENDER,
        type: "0x1::fungible_asset::Withdraw",
      },
      // Remaining 98 rows belong to version 5002 -> total = 100 (cap hit at 5002)
      ...Array.from({length: INDEXER_SUMMARY_ROW_LIMIT - 2}, (_, idx) => ({
        transaction_version: 5002,
        amount: "1",
        asset_type: APT_FA,
        owner_address: RECEIVER,
        type: "0x1::fungible_asset::Deposit",
        event_index: idx,
      })),
    ];

    const summaries = mapUserTransactionSummariesResult([5003, 5002, 5001], {
      user_transactions: [
        makeUserRow({version: 5003}),
        makeUserRow({version: 5002}),
        makeUserRow({version: 5001}),
      ],
      block_metadata_transactions: [],
      signatures: [],
      gas_activities: [5003, 5002, 5001].map((v) => ({
        transaction_version: v,
        amount: 100,
        is_gas_fee: true,
        is_transaction_success: true,
      })),
      t0: saturatedRows,
    });

    expect(summaries.has(5003)).toBe(true);
    expect(summaries.has(5002)).toBe(false);
    expect(summaries.has(5001)).toBe(false);
  });
});

describe("fetchUserTransactionSummaries & query options", () => {
  it("issues 1 batched queryIndexer request for 25 versions and returns all summaries", async () => {
    const versions = Array.from({length: 25}, (_, i) => 9000 - i);
    const queryIndexer = vi.fn().mockResolvedValue({
      user_transactions: versions.map((v) => makeUserRow({version: v})),
      block_metadata_transactions: [],
      signatures: [],
      gas_activities: versions.map((v) => ({
        transaction_version: v,
        amount: 200,
        is_gas_fee: true,
        is_transaction_success: true,
      })),
      t0: [],
      t1: [],
      t2: [],
    });

    const summaries = await fetchUserTransactionSummaries(
      {queryIndexer},
      versions,
    );
    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(summaries.size).toBe(25);
  });

  it("skips queryIndexer when version list is empty", async () => {
    const queryIndexer = vi.fn();
    const summaries = await fetchUserTransactionSummaries({queryIndexer}, []);
    expect(queryIndexer).not.toHaveBeenCalled();
    expect(summaries.size).toBe(0);
  });

  it("configures immutable React Query caching and gates on GraphQL support", () => {
    const client = {queryIndexer: vi.fn()};
    const enabledOpts = userTransactionSummariesQueryOptions(
      [10, 9],
      client,
      "https://api.mainnet.aptoslabs.com/v1",
      true,
    );
    expect(enabledOpts.enabled).toBe(true);
    expect(enabledOpts.staleTime).toBe(Number.POSITIVE_INFINITY);
    expect(enabledOpts.gcTime).toBe(24 * 60 * 60 * 1000);
    expect(enabledOpts.refetchOnWindowFocus).toBe(false);
    expect(enabledOpts.refetchOnReconnect).toBe(false);
    expect(enabledOpts.refetchOnMount).toBe(false);

    const disabledOpts = userTransactionSummariesQueryOptions(
      [10, 9],
      client,
      "http://127.0.0.1:8080/v1",
      false,
    );
    expect(disabledOpts.enabled).toBe(false);
  });
});

describe("parseIndexerActivitiesForBalanceChanges", () => {
  it("maps deposits/withdrawals, standardizes APT FA ids, and ignores non-transfer events", () => {
    const changes = parseIndexerActivitiesForBalanceChanges(
      [
        {
          transaction_version: 100,
          amount: "500000000",
          asset_type: "0x1::aptos_coin::AptosCoin",
          owner_address: SENDER,
          type: "0x1::coin::WithdrawEvent",
        },
        {
          transaction_version: 100,
          amount: "500000000",
          asset_type: "0xa",
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
        },
        {
          transaction_version: 100,
          amount: "1000",
          asset_type: APT_FA,
          owner_address: SENDER,
          type: "0x1::aptos_coin::GasFeeEvent",
        },
        {
          transaction_version: 100,
          amount: "1000000",
          asset_type:
            "0xbae207659db88bea0cbead6da0ed00aac12edcdda169e591cd41c94180b46f3b",
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
          metadata: {
            asset_type:
              "0xbae207659db88bea0cbead6da0ed00aac12edcdda169e591cd41c94180b46f3b",
            decimals: 6,
            symbol: "USDC",
          },
        },
      ],
      undefined,
      Network.MAINNET,
    );

    // GasFeeEvent skipped -> 3 transfer balance changes
    expect(changes).toHaveLength(3);
    expect(changes[0]).toMatchObject({
      address: SENDER,
      amount: -500000000n,
      type: "Withdraw",
      known: true,
      asset: {
        decimals: 8,
        symbol: "APT",
        id: APT_FA,
      },
    });
    expect(changes[1]).toMatchObject({
      address: RECEIVER,
      amount: 500000000n,
      type: "Deposit",
      known: true,
      asset: {
        decimals: 8,
        symbol: "APT",
        id: APT_FA,
      },
    });
    expect(changes[2]).toMatchObject({
      address: RECEIVER,
      amount: 1000000n,
      type: "Deposit",
      asset: {
        decimals: 6,
        symbol: "USDC",
      },
    });
  });
});
