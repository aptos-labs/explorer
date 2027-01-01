import {Account, SigningSchemeInput} from "@aptos-labs/ts-sdk";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {AptosSdkClient} from "../aptosSdkClient";
import {
  resetArchivalEndpointCache,
  seedPrunedWatermarkFromLedgerInfo,
} from "../archivalNode";
import type {AptosClient} from "../legacyClient";
// Covers FEAT-ACCOUNT-010 — Account key type & public key resolution across
// fullnode REST, archival REST, and Indexer GraphQL (incl. pruned history,
// greg.apt, orderless/stateless accounts, and post-rotation orderless txns)
import {resolveAccountKeyType} from "./useGetAccountKeyType";

const GREG_ADDRESS =
  "0xc67545d6f3d36ed01efc9b28cbfd0c1ae326d5d262dd077a29539bcee0edce9e";
const GREG_PUBLIC_KEY =
  "0xfc0947a61275f90ed089e1584143362eb236b11d72f901b8c2a5ca546f7fa34f";
const GREG_TXN = {
  type: "user_transaction",
  version: "7681974096",
  hash: "0x1d340c5f3b3740273baecbc8a9ed522916fd3167cdef599476d31892b29d8a23",
  sender: GREG_ADDRESS,
  sequence_number: "2531",
  signature: {
    type: "ed25519_signature",
    public_key: GREG_PUBLIC_KEY,
    signature:
      "0x9bbabac2c0f0f095b683011d2c522c0d293058401b4412aa773ca142d67b7757a4d9fd092f8b58b30b949f4c480cbd387f42d6d5728b07dca513e0879c3bf609",
  },
};

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
    text: async () => JSON.stringify(body),
    body: {cancel: async () => {}},
  } as unknown as Response;
}

function makeMockClients(overrides?: {
  fullnode?: string;
  network?: string;
  getAccountTransactions?: ReturnType<typeof vi.fn>;
  getTransactionByVersion?: ReturnType<typeof vi.fn>;
  queryIndexer?: ReturnType<typeof vi.fn>;
}) {
  const fullnode =
    overrides?.fullnode ?? "https://api.mainnet.aptoslabs.com/v1";
  const getAccountTransactions =
    overrides?.getAccountTransactions ?? vi.fn(async () => []);
  const getTransactionByVersion = overrides?.getTransactionByVersion ?? vi.fn();
  const queryIndexer = overrides?.queryIndexer ?? vi.fn(async () => ({}));

  const aptosClient = {
    nodeUrl: fullnode,
    getAccountTransactions,
  } as unknown as AptosClient;

  const sdkV2Client = {
    config: {
      fullnode,
      network: overrides?.network ?? "mainnet",
      clientConfig: {API_KEY: "AG-test-client-key"},
    },
    getTransactionByVersion,
    queryIndexer,
  } as unknown as AptosSdkClient;

  return {
    aptosClient,
    sdkV2Client,
    getAccountTransactions,
    getTransactionByVersion,
    queryIndexer,
  };
}

describe("FEAT-ACCOUNT-010 — resolveAccountKeyType", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetArchivalEndpointCache();
  });

  it("recovers greg.apt from archival REST when the pruned fullnode returns [] for start=seqNum-1", async () => {
    const fullnode = "https://api.mainnet.aptoslabs.com/v1";
    seedPrunedWatermarkFromLedgerInfo(fullnode, "8591353514", "mainnet");

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(200, [GREG_TXN]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const {aptosClient, sdkV2Client, getAccountTransactions, queryIndexer} =
      makeMockClients({
        fullnode,
        getAccountTransactions: vi.fn(async () => []),
      });

    const result = await resolveAccountKeyType({
      address: GREG_ADDRESS,
      sequenceNumber: "2532",
      authenticationKey: GREG_ADDRESS,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(getAccountTransactions).toHaveBeenCalledWith(GREG_ADDRESS, {
      start: 2531n,
      limit: 1,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [archivalUrl, init] = fetchMock.mock.calls[0];
    expect(archivalUrl).toBe(
      `https://archive.mainnet.aptoslabs.com/v1/accounts/${GREG_ADDRESS}/transactions?start=2531&limit=1`,
    );
    expect(init?.credentials).toBe("omit");
    expect(init?.headers).toBeUndefined();
    expect(queryIndexer).not.toHaveBeenCalled();

    expect(result.keyType).toEqual({
      scheme: "Ed25519",
      rawType: "ed25519_signature",
    });
    expect(result.publicKey?.derivedAuthenticationKey).toBe(GREG_ADDRESS);
    expect(result.publicKey?.keys[0].value).toBe(GREG_PUBLIC_KEY);
    expect(result.transactionVersion).toBe("7681974096");
    expect(result.transactionHash).toBe(GREG_TXN.hash);
  });

  it("uses the serving fullnode directly without touching archival or indexer when unpruned", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const {aptosClient, sdkV2Client, queryIndexer} = makeMockClients({
      getAccountTransactions: vi.fn(async () => [GREG_TXN]),
    });

    const result = await resolveAccountKeyType({
      address: GREG_ADDRESS,
      sequenceNumber: "2532",
      authenticationKey: GREG_ADDRESS,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(queryIndexer).not.toHaveBeenCalled();
    expect(result.keyType?.scheme).toBe("Ed25519");
    expect(result.transactionVersion).toBe("7681974096");
  });

  it("falls back to archival REST when fullnode responds with 410 Gone", async () => {
    const fullnode = "https://api.mainnet.aptoslabs.com/v1";
    seedPrunedWatermarkFromLedgerInfo(fullnode, "8591353514", "mainnet");
    const fetchMock = vi.fn(async () => jsonResponse(200, [GREG_TXN]));
    vi.stubGlobal("fetch", fetchMock);

    const prunedErr = Object.assign(new Error("Aptos API error 410"), {
      status: 410,
    });
    const {aptosClient, sdkV2Client} = makeMockClients({
      fullnode,
      getAccountTransactions: vi.fn(async () => {
        throw prunedErr;
      }),
    });

    const result = await resolveAccountKeyType({
      address: GREG_ADDRESS,
      sequenceNumber: "2532",
      authenticationKey: GREG_ADDRESS,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(result.keyType?.scheme).toBe("Ed25519");
    expect(result.transactionVersion).toBe("7681974096");
  });

  it("fails fast on 429 rate-limit errors without fanning out to archival or indexer", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const rateLimitErr = Object.assign(new Error("Too Many Requests"), {
      status: 429,
    });
    const {aptosClient, sdkV2Client, queryIndexer} = makeMockClients({
      getAccountTransactions: vi.fn(async () => {
        throw rateLimitErr;
      }),
    });

    await expect(
      resolveAccountKeyType({
        address: GREG_ADDRESS,
        sequenceNumber: "2532",
        authenticationKey: GREG_ADDRESS,
        aptosClient,
        sdkV2Client,
        graphqlSupported: true,
      }),
    ).rejects.toThrow("Too Many Requests");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(queryIndexer).not.toHaveBeenCalled();
  });

  it("falls back to Indexer GraphQL user_transactions(sender, sequence_number) when archival misses", async () => {
    const fullnode = "https://api.devnet.aptoslabs.com/v1";
    seedPrunedWatermarkFromLedgerInfo(fullnode, "0", "devnet");

    const singleEd = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const addr = singleEd.accountAddress.toStringLong();
    const pkHex = singleEd.publicKey.publicKey.toString();

    const queryIndexer = vi.fn(async () => ({
      user_transactions: [
        {
          version: 9001,
          sender: addr,
          sequence_number: 4,
          max_gas_amount: 1000,
          gas_unit_price: 100,
          expiration_timestamp_secs: "2027-01-01T00:00:00",
          timestamp: "2027-01-01T00:00:00",
          entry_function_id_str: "0x1::aptos_account::transfer",
          signature: {
            type: "single_key_signature",
            signer: addr,
            public_key: pkHex,
            signature: `0x${"aa".repeat(64)}`,
            is_sender_primary: true,
            public_key_type: "ed25519",
            any_signature_type: "ed25519",
          },
        },
      ],
    }));

    const {aptosClient, sdkV2Client} = makeMockClients({
      fullnode,
      network: "devnet",
      getAccountTransactions: vi.fn(async () => []),
      queryIndexer,
    });

    const result = await resolveAccountKeyType({
      address: addr,
      sequenceNumber: "5",
      authenticationKey: addr,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(result.keyType).toEqual({
      scheme: "Single Key",
      innerType: "Ed25519",
      rawType: "single_key_signature",
      subKeys: [{type: "ed25519", display: "Ed25519"}],
      totalKeys: 1,
    });
    expect(result.publicKey?.derivedAuthenticationKey).toBe(addr);
    expect(result.publicKey?.keys[0].value).toBe(pkHex);
    expect(result.transactionVersion).toBe("9001");
  });

  it("detects orderless / stateless account key types when sequence_number is 0", async () => {
    const singleKeyAccount = Account.generate({
      scheme: SigningSchemeInput.Secp256k1Ecdsa,
    });
    const addr = singleKeyAccount.accountAddress.toStringLong();
    const pkHex = singleKeyAccount.publicKey.publicKey.toString();

    const queryIndexer = vi.fn(async () => ({
      recent: [
        {
          transaction_version: 5005,
          user_transaction: {
            version: 5005,
            sender: `0x${"99".repeat(32)}`, // incoming transfer — must skip
          },
        },
        {
          transaction_version: 5002,
          user_transaction: {
            version: 5002,
            sender: addr, // orderless transaction sent by this account
          },
        },
      ],
      fallback: [],
    }));

    const getTransactionByVersion = vi.fn(async () => ({
      type: "user_transaction",
      version: "5002",
      hash: "0xorderless",
      sender: addr,
      sequence_number: "0",
      replay_protection_nonce: "42",
      signature: {
        type: "single_sender",
        public_key: {type: "secp256k1_ecdsa", value: pkHex},
        signature: {type: "secp256k1_ecdsa", value: `0x${"bb".repeat(64)}`},
      },
    }));

    const {aptosClient, sdkV2Client} = makeMockClients({
      getTransactionByVersion,
      queryIndexer,
    });

    const result = await resolveAccountKeyType({
      address: addr,
      sequenceNumber: "0",
      authenticationKey: addr,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(getTransactionByVersion).toHaveBeenCalledTimes(1);
    expect(result.keyType).toEqual({
      scheme: "Single Key",
      innerType: "Secp256k1 ECDSA",
      rawType: "single_sender",
      subKeys: [{type: "secp256k1_ecdsa", display: "Secp256k1 ECDSA"}],
      totalKeys: 1,
    });
    expect(result.publicKey?.derivedAuthenticationKey).toBe(addr);
    expect(result.transactionVersion).toBe("5002");
  });

  it("returns empty result cleanly for sequence_number 0 accounts with only incoming transactions or indexer errors", async () => {
    const addr = `0x${"01".repeat(32)}`;
    const {aptosClient, sdkV2Client} = makeMockClients({
      queryIndexer: vi.fn(async () => ({
        recent: [
          {
            transaction_version: 100,
            user_transaction: {version: 100, sender: `0x${"02".repeat(32)}`},
          },
        ],
        fallback: [],
      })),
    });

    const empty = await resolveAccountKeyType({
      address: addr,
      sequenceNumber: "0",
      authenticationKey: addr,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });
    expect(empty).toEqual({
      keyType: null,
      publicKey: null,
      transactionVersion: null,
      transactionHash: null,
    });

    // Degrades gracefully on indexer errors when sequence_number === 0
    const {aptosClient: c2, sdkV2Client: v2} = makeMockClients({
      queryIndexer: vi.fn(async () => {
        throw new Error("429");
      }),
    });
    const degraded = await resolveAccountKeyType({
      address: addr,
      sequenceNumber: "0",
      authenticationKey: addr,
      aptosClient: c2,
      sdkV2Client: v2,
      graphqlSupported: true,
    });
    expect(degraded.keyType).toBeNull();
  });

  it("detects a newer post-rotation orderless transaction when seqNum-1 key no longer matches authenticationKey", async () => {
    const oldAcc = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const newAcc = Account.generate({
      scheme: SigningSchemeInput.Secp256k1Ecdsa,
    });
    const addr = oldAcc.accountAddress.toStringLong();
    const rotatedAuthKey = newAcc.accountAddress.toStringLong();

    const oldTxn = {
      type: "user_transaction",
      version: "1000",
      hash: "0xold",
      sender: addr,
      sequence_number: "4",
      signature: {
        type: "ed25519_signature",
        public_key: oldAcc.publicKey.toString(),
        signature: `0x${"11".repeat(64)}`,
      },
    };
    const newOrderlessTxn = {
      type: "user_transaction",
      version: "2000",
      hash: "0xnew",
      sender: addr,
      sequence_number: "0",
      replay_protection_nonce: "7",
      signature: {
        type: "single_sender",
        public_key: {
          type: "secp256k1_ecdsa",
          value: newAcc.publicKey.publicKey.toString(),
        },
        signature: {type: "secp256k1_ecdsa", value: `0x${"22".repeat(64)}`},
      },
    };

    const queryIndexer = vi.fn(async () => ({
      recent: [
        {
          transaction_version: 2000,
          user_transaction: {version: 2000, sender: addr},
        },
      ],
    }));

    const {aptosClient, sdkV2Client} = makeMockClients({
      getAccountTransactions: vi.fn(async () => [oldTxn]),
      getTransactionByVersion: vi.fn(async () => newOrderlessTxn),
      queryIndexer,
    });

    const result = await resolveAccountKeyType({
      address: addr,
      sequenceNumber: "5",
      authenticationKey: rotatedAuthKey,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(result.keyType?.innerType).toBe("Secp256k1 ECDSA");
    expect(result.publicKey?.derivedAuthenticationKey).toBe(rotatedAuthKey);
    expect(result.transactionVersion).toBe("2000");
  });

  it("does not fire extra GraphQL queries for DAA abstract_signature accounts returned by REST", async () => {
    const addr = `0x${"ab".repeat(32)}`;
    const daaTxn = {
      type: "user_transaction",
      version: "777",
      hash: "0xdaa",
      sender: addr,
      sequence_number: "0",
      signature: {
        type: "fee_payer_signature",
        fee_payer_address: `0x${"fe".repeat(32)}`,
        sender: {
          type: "abstract_signature",
          function_info: "0x1::solana_derivable_account::authenticate",
          auth_data: "0xdeadbeef",
        },
        secondary_signer_addresses: [],
        secondary_signers: [],
        fee_payer_signer: {
          type: "ed25519_signature",
          public_key: GREG_PUBLIC_KEY,
          signature: `0x${"11".repeat(64)}`,
        },
      },
    };

    const {aptosClient, sdkV2Client, queryIndexer} = makeMockClients({
      getAccountTransactions: vi.fn(async () => [daaTxn]),
    });

    const result = await resolveAccountKeyType({
      address: addr,
      sequenceNumber: "1",
      authenticationKey: addr,
      aptosClient,
      sdkV2Client,
      graphqlSupported: true,
    });

    expect(queryIndexer).not.toHaveBeenCalled();
    expect(result.keyType).toEqual({
      scheme: "Derivable Account Abstraction",
      innerType: "Solana",
      rawType: "abstract_signature",
    });
    expect(result.publicKey).toBeNull();
    expect(result.transactionVersion).toBe("777");
  });
});
