import {describe, expect, it} from "vitest";
import type {Types} from "~/types/aptos";
import {
  getCoinBalanceChangeForAccount,
  getTransactionAmount,
  getTransactionCounterparty,
  isMultisigTransaction,
  parseIndexerActivitiesForBalanceChanges,
  parseRawEventsForBalanceChanges,
  TRANSACTION_BALANCE_CHANGES_QUERY,
} from "./utils";

function makeUserTx(
  func: string,
  args: unknown[],
  typeArgs: string[] = [],
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: "user_transaction",
    payload: {
      type: "entry_function_payload",
      function: func,
      type_arguments: typeArgs,
      arguments: args,
    },
    ...extra,
  };
}

function makeObjectCoreChange(address: string, owner: string) {
  return {
    type: "write_resource",
    address,
    data: {
      type: "0x1::object::ObjectCore",
      data: {owner},
    },
  };
}

function makeUserTransaction(
  overrides: Partial<Types.Transaction_UserTransaction> = {},
): Types.Transaction_UserTransaction {
  return {
    type: "user_transaction",
    version: "1",
    hash: "0xabc",
    state_change_hash: "0x",
    event_root_hash: "0x",
    state_checkpoint_hash: null,
    gas_used: "100",
    success: true,
    vm_status: "Executed successfully",
    accumulator_root_hash: "0x",
    changes: [],
    sender:
      "0x0000000000000000000000000000000000000000000000000000000000000099",
    sequence_number: "0",
    max_gas_amount: "10000",
    gas_unit_price: "100",
    expiration_timestamp_secs: "999999999",
    payload: {
      type: "entry_function_payload",
      function: "0x1::aptos_account::transfer",
      type_arguments: [],
      arguments: [],
    },
    events: [],
    timestamp: "1000000",
    ...overrides,
  };
}

const DELEGATOR_ADDR =
  "0x0000000000000000000000000000000000000000000000000000000000000099";
const POOL_ADDR =
  "0x06099edbe54f242bad50020dfd67646b1e46282999483e7064e70f02f7ea3c15";
const RECEIVER_ADDR =
  "0x0000000000000000000000000000000000000000000000000000000000000055";

// Covers FEAT-TXN-013 (multisig transaction identification)
describe("isMultisigTransaction", () => {
  it("returns true for multisig_payload transactions", () => {
    const tx = {
      type: "user_transaction",
      payload: {
        type: "multisig_payload",
        multisig_address: "0xabc",
      },
      events: [],
    };
    expect(isMultisigTransaction(tx as never)).toBe(true);
  });

  it("returns true when a 0x1::multisig_account event is emitted", () => {
    const tx = makeUserTransaction({
      events: [
        {
          guid: {
            creation_number: "0",
            account_address: "0x0",
          },
          sequence_number: "0",
          type: "0x1::multisig_account::TransactionExecutionSucceeded",
          data: {},
        } as never,
      ],
    });
    expect(isMultisigTransaction(tx)).toBe(true);
  });

  it("returns false for ordinary entry function transactions", () => {
    const tx = makeUserTransaction();
    expect(isMultisigTransaction(tx)).toBe(false);
  });

  it("returns false for transactions without a payload or events", () => {
    const tx = {type: "block_metadata_transaction"};
    expect(isMultisigTransaction(tx as never)).toBe(false);
  });
});

describe("getTransactionCounterparty", () => {
  it("returns undefined for non-user transactions", () => {
    const tx = {type: "block_metadata_transaction"};
    expect(getTransactionCounterparty(tx as never)).toBeUndefined();
  });

  it("returns undefined for user transactions without payload", () => {
    const tx = {type: "user_transaction"};
    expect(getTransactionCounterparty(tx as never)).toBeUndefined();
  });

  it("returns undefined for script payloads", () => {
    const tx = {
      type: "user_transaction",
      payload: {type: "script_payload"},
    };
    expect(getTransactionCounterparty(tx as never)).toBeUndefined();
  });

  // Covers FEAT-TXN-002 — fullnode-decrypted encrypted transaction payloads.
  it("parses the decrypted entry function from encrypted transaction payloads", () => {
    const tx = makeUserTransaction({
      sender:
        "0x669291ab678028bea9473c65e30f2288704b99363b0aa9f5742a7bf41e1c988e",
      payload: {
        type: "encrypted_transaction_payload",
        payload_hash:
          "0x7defbf110ee5b97003b0837d195f4e7c7ed4e308ee723e64b11b32f8b6f040e4",
        ciphertext: "0x01",
        encryption_epoch: "34294",
        encrypted_state: "decrypted",
        decryption_nonce: "0xdf02f1eacd7d27557974501fe618a872",
        decrypted_payload: {
          type: "entry_function_payload",
          function: "0x1::coin::transfer",
          type_arguments: ["0x1::aptos_coin::AptosCoin"],
          arguments: [
            "0x4164f8b7373197e41f0d89fafc5a733bce2f368e2d41ac2b804b467d8a26bf4b",
            "1",
          ],
        },
      },
      changes: [
        {
          type: "write_resource",
          address:
            "0x3f543a372c70f62a6aaac32cb981f587b7c75c75b45f49a236e3990f20cc20e9",
          data: {
            type: "0x1::fungible_asset::FungibleStore",
            data: {metadata: {inner: "0xa"}},
          },
        },
        {
          type: "write_resource",
          address:
            "0x3f543a372c70f62a6aaac32cb981f587b7c75c75b45f49a236e3990f20cc20e9",
          data: {
            type: "0x1::object::ObjectCore",
            data: {
              owner:
                "0x669291ab678028bea9473c65e30f2288704b99363b0aa9f5742a7bf41e1c988e",
            },
          },
        },
        {
          type: "write_resource",
          address:
            "0x9b5cb82c100be68941eaa4dbec9aac5126e8cf6b88cb098d5088773d73f82ca",
          data: {
            type: "0x1::fungible_asset::FungibleStore",
            data: {metadata: {inner: "0xa"}},
          },
        },
        {
          type: "write_resource",
          address:
            "0x9b5cb82c100be68941eaa4dbec9aac5126e8cf6b88cb098d5088773d73f82ca",
          data: {
            type: "0x1::object::ObjectCore",
            data: {
              owner:
                "0x4164f8b7373197e41f0d89fafc5a733bce2f368e2d41ac2b804b467d8a26bf4b",
            },
          },
        },
      ] as never,
      events: [
        {
          guid: {creation_number: "0", account_address: "0x0"},
          sequence_number: "0",
          type: "0x1::fungible_asset::Withdraw",
          data: {
            amount: "1",
            store:
              "0x3f543a372c70f62a6aaac32cb981f587b7c75c75b45f49a236e3990f20cc20e9",
          },
        },
        {
          guid: {creation_number: "0", account_address: "0x0"},
          sequence_number: "0",
          type: "0x1::fungible_asset::Deposit",
          data: {
            amount: "1",
            store:
              "0x9b5cb82c100be68941eaa4dbec9aac5126e8cf6b88cb098d5088773d73f82ca",
          },
        },
      ] as never,
    });

    expect(getTransactionCounterparty(tx)).toEqual({
      address:
        "0x4164f8b7373197e41f0d89fafc5a733bce2f368e2d41ac2b804b467d8a26bf4b",
      role: "receiver",
    });
    expect(getTransactionAmount(tx)).toBe(BigInt(1));
  });

  describe("coin transfers (receiver at arguments[0])", () => {
    it("parses 0x1::coin::transfer", () => {
      const tx = makeUserTx(
        "0x1::coin::transfer",
        ["0xrecipient", "1000"],
        ["0x1::aptos_coin::AptosCoin"],
      );
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });

    it("parses 0x1::aptos_account::transfer", () => {
      const tx = makeUserTx("0x1::aptos_account::transfer", [
        "0xrecipient",
        "5000",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });

    it("parses 0x1::aptos_account::transfer_coins", () => {
      const tx = makeUserTx("0x1::aptos_account::transfer_coins", [
        "0xrecipient",
        "2000",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });

    it("parses 0x1::aptos_account::fungible_transfer_only", () => {
      const tx = makeUserTx("0x1::aptos_account::fungible_transfer_only", [
        "0xrecipient",
        "3000",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });
  });

  describe("object/FA transfers (receiver at arguments[1])", () => {
    it("parses 0x1::object::transfer", () => {
      const tx = makeUserTx("0x1::object::transfer", [
        "0xobject_addr",
        "0xrecipient",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });

    it("parses 0x1::object::transfer_call", () => {
      const tx = makeUserTx("0x1::object::transfer_call", [
        "0xobject_addr",
        "0xrecipient",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });

    it("parses 0x1::aptos_account::transfer_fungible_assets", () => {
      const tx = makeUserTx("0x1::aptos_account::transfer_fungible_assets", [
        {
          inner:
            "0x357b0b74bc833e95a115ad22604854d6b0fca151cecd94111770e5d6ffc9dc2b",
        },
        "0xb5fcaf97d7716f1cfd0d7ae592a85c31cc98f7e44f492f372b34fd7386e015c7",
        "15021000000",
      ]);
      const result = getTransactionCounterparty(tx as never);
      expect(result).toEqual({
        address:
          "0xb5fcaf97d7716f1cfd0d7ae592a85c31cc98f7e44f492f372b34fd7386e015c7",
        role: "receiver",
      });
    });

    it("parses 0x1::primary_fungible_store::transfer", () => {
      const tx = makeUserTx("0x1::primary_fungible_store::transfer", [
        {inner: "0xmetadata"},
        "0xrecipient",
        "5000",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });
  });

  describe("store-to-store FA transfers (receiver resolved from changes)", () => {
    const storeAddr =
      "0x0000000000000000000000000000000000000000000000000000000000000abc";
    const ownerAddr =
      "0x0000000000000000000000000000000000000000000000000000000000001234";

    it("parses 0x1::fungible_asset::transfer with ObjectCore change", () => {
      const tx = makeUserTx(
        "0x1::fungible_asset::transfer",
        [{inner: "0xfrom_store"}, {inner: storeAddr}, "1000"],
        [],
        {changes: [makeObjectCoreChange(storeAddr, ownerAddr)]},
      );
      const result = getTransactionCounterparty(tx as never);
      expect(result).toEqual({
        address: ownerAddr,
        role: "receiver",
      });
    });

    it("parses 0x1::dispatchable_fungible_asset::transfer with ObjectCore change", () => {
      const tx = makeUserTx(
        "0x1::dispatchable_fungible_asset::transfer",
        [{inner: "0xfrom_store"}, {inner: storeAddr}, "2000"],
        [],
        {changes: [makeObjectCoreChange(storeAddr, ownerAddr)]},
      );
      const result = getTransactionCounterparty(tx as never);
      expect(result).toEqual({
        address: ownerAddr,
        role: "receiver",
      });
    });

    it("falls through to smart contract when no changes available", () => {
      const tx = makeUserTx("0x1::fungible_asset::transfer", [
        {inner: "0xfrom_store"},
        {inner: storeAddr},
        "1000",
      ]);
      const result = getTransactionCounterparty(tx as never);
      expect(result).toEqual({
        address:
          "0x0000000000000000000000000000000000000000000000000000000000000001",
        role: "smartContract",
      });
    });
  });

  describe("batch FA transfer", () => {
    it("returns single receiver for batch with one recipient", () => {
      const tx = makeUserTx(
        "0x1::aptos_account::batch_transfer_fungible_assets",
        [{inner: "0xmetadata"}, ["0xrecipient_a"], ["1000"]],
      );
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient_a",
        role: "receiver",
      });
    });

    it("falls through for batch with multiple recipients", () => {
      const tx = makeUserTx(
        "0x1::aptos_account::batch_transfer_fungible_assets",
        [
          {inner: "0xmetadata"},
          ["0xrecipient_a", "0xrecipient_b"],
          ["1000", "2000"],
        ],
      );
      const result = getTransactionCounterparty(tx as never);
      expect(result).toEqual({
        address:
          "0x0000000000000000000000000000000000000000000000000000000000000001",
        role: "smartContract",
      });
    });

    it("falls through for batch with empty recipients", () => {
      const tx = makeUserTx(
        "0x1::aptos_account::batch_transfer_fungible_assets",
        [{inner: "0xmetadata"}, [], []],
      );
      const result = getTransactionCounterparty(tx as never);
      expect(result).toEqual({
        address:
          "0x0000000000000000000000000000000000000000000000000000000000000001",
        role: "smartContract",
      });
    });
  });

  describe("token v2 soulbound mint", () => {
    it("parses 0x4::aptos_token::mint_soul_bound with receiver at arguments[7]", () => {
      const args = Array(8).fill("0x0");
      args[7] = "0xrecipient";
      const tx = makeUserTx("0x4::aptos_token::mint_soul_bound", args);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });
  });

  describe("smart contract interactions", () => {
    it("returns standardized smart contract address for unknown functions", () => {
      const tx = makeUserTx("0xdeadbeef::my_module::do_something", [
        "arg1",
        "arg2",
      ]);
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address:
          "0x00000000000000000000000000000000000000000000000000000000deadbeef",
        role: "smartContract",
      });
    });
  });

  describe("multisig payload", () => {
    it("parses receiver from multisig entry function payload", () => {
      const tx = {
        type: "user_transaction",
        payload: {
          type: "multisig_payload",
          multisig_address: "0xmultisig",
          transaction_payload: {
            type: "entry_function_payload",
            function: "0x1::aptos_account::transfer_fungible_assets",
            type_arguments: [],
            arguments: [{inner: "0xmetadata"}, "0xrecipient", "1000"],
          },
        },
      };
      expect(getTransactionCounterparty(tx as never)).toEqual({
        address: "0xrecipient",
        role: "receiver",
      });
    });
  });
});

describe("getCoinBalanceChangeForAccount", () => {
  it("returns 0 for an account not involved in the transaction", () => {
    const txn = makeUserTransaction();
    expect(getCoinBalanceChangeForAccount(txn, POOL_ADDR)).toBe(BigInt(0));
  });

  it("returns correct balance for a standard coin transfer (sender)", () => {
    const txn = makeUserTransaction({
      changes: [
        {
          type: "write_resource",
          address: DELEGATOR_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "0"},
              deposit_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
        {
          type: "write_resource",
          address: RECEIVER_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "1000"},
              deposit_events: {
                guid: {id: {addr: RECEIVER_ADDR, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: RECEIVER_ADDR, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
      ],
      events: [
        {
          type: "0x1::coin::WithdrawEvent",
          guid: {account_address: DELEGATOR_ADDR, creation_number: "3"},
          sequence_number: "0",
          data: {amount: "1000"},
        },
        {
          type: "0x1::coin::DepositEvent",
          guid: {account_address: RECEIVER_ADDR, creation_number: "2"},
          sequence_number: "0",
          data: {amount: "1000"},
        },
      ],
    });

    expect(getCoinBalanceChangeForAccount(txn, DELEGATOR_ADDR)).toBe(
      BigInt(-1000),
    );
    expect(getCoinBalanceChangeForAccount(txn, RECEIVER_ADDR)).toBe(
      BigInt(1000),
    );
  });

  it("returns inferred positive amount for delegation pool add_stake", () => {
    const txn = makeUserTransaction({
      payload: {
        type: "entry_function_payload",
        function: "0x1::delegation_pool::add_stake",
        type_arguments: [],
        arguments: [POOL_ADDR, "5000000"],
      },
      changes: [
        {
          type: "write_resource",
          address: DELEGATOR_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "0"},
              deposit_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
        {
          type: "write_resource",
          address: POOL_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::stake::StakePool",
            data: {active: {value: "5000000"}},
          },
        } as unknown as Types.WriteSetChange,
      ],
      events: [
        {
          type: "0x1::coin::WithdrawEvent",
          guid: {account_address: DELEGATOR_ADDR, creation_number: "3"},
          sequence_number: "0",
          data: {amount: "5000000"},
        },
      ],
    });

    const poolChange = getCoinBalanceChangeForAccount(txn, POOL_ADDR);
    expect(poolChange).toBe(BigInt(5000000));

    const delegatorChange = getCoinBalanceChangeForAccount(txn, DELEGATOR_ADDR);
    expect(delegatorChange).toBe(BigInt(-5000000));
  });

  it("returns inferred negative amount for delegation pool withdraw", () => {
    const txn = makeUserTransaction({
      payload: {
        type: "entry_function_payload",
        function: "0x1::delegation_pool::withdraw",
        type_arguments: [],
        arguments: [POOL_ADDR, "3000000"],
      },
      changes: [
        {
          type: "write_resource",
          address: DELEGATOR_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "3000000"},
              deposit_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
        {
          type: "write_resource",
          address: POOL_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::stake::StakePool",
            data: {active: {value: "0"}},
          },
        } as unknown as Types.WriteSetChange,
      ],
      events: [
        {
          type: "0x1::coin::DepositEvent",
          guid: {account_address: DELEGATOR_ADDR, creation_number: "2"},
          sequence_number: "0",
          data: {amount: "3000000"},
        },
      ],
    });

    const poolChange = getCoinBalanceChangeForAccount(txn, POOL_ADDR);
    expect(poolChange).toBe(BigInt(-3000000));

    const delegatorChange = getCoinBalanceChangeForAccount(txn, DELEGATOR_ADDR);
    expect(delegatorChange).toBe(BigInt(3000000));
  });

  it("handles address normalization (short address lookup)", () => {
    const shortAddr = "0x1";
    const fullAddr =
      "0x0000000000000000000000000000000000000000000000000000000000000001";
    const txn = makeUserTransaction({
      changes: [
        {
          type: "write_resource",
          address: fullAddr,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "500"},
              deposit_events: {guid: {id: {addr: fullAddr, creation_num: "2"}}},
              withdraw_events: {
                guid: {id: {addr: fullAddr, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
      ],
      events: [
        {
          type: "0x1::coin::DepositEvent",
          guid: {account_address: fullAddr, creation_number: "2"},
          sequence_number: "0",
          data: {amount: "500"},
        },
      ],
    });

    expect(getCoinBalanceChangeForAccount(txn, shortAddr)).toBe(BigInt(500));
    expect(getCoinBalanceChangeForAccount(txn, fullAddr)).toBe(BigInt(500));
  });

  it("returns 0 for account with write set changes but balanced coin flow", () => {
    const otherAddr =
      "0x0000000000000000000000000000000000000000000000000000000000000077";
    const txn = makeUserTransaction({
      changes: [
        {
          type: "write_resource",
          address: DELEGATOR_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "0"},
              deposit_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
        {
          type: "write_resource",
          address: otherAddr,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "1000"},
              deposit_events: {
                guid: {id: {addr: otherAddr, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: otherAddr, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
        {
          type: "write_resource",
          address: POOL_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::stake::StakePool",
            data: {active: {value: "0"}},
          },
        } as unknown as Types.WriteSetChange,
      ],
      events: [
        {
          type: "0x1::coin::WithdrawEvent",
          guid: {account_address: DELEGATOR_ADDR, creation_number: "3"},
          sequence_number: "0",
          data: {amount: "1000"},
        },
        {
          type: "0x1::coin::DepositEvent",
          guid: {account_address: otherAddr, creation_number: "2"},
          sequence_number: "0",
          data: {amount: "1000"},
        },
      ],
    });

    expect(getCoinBalanceChangeForAccount(txn, POOL_ADDR)).toBe(BigInt(0));
  });
});

describe("getTransactionAmount", () => {
  it("returns the larger of deposits and withdrawals", () => {
    const txn = makeUserTransaction({
      changes: [
        {
          type: "write_resource",
          address: DELEGATOR_ADDR,
          state_key_hash: "0x",
          data: {
            type: "0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>",
            data: {
              coin: {value: "0"},
              deposit_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "2"}},
              },
              withdraw_events: {
                guid: {id: {addr: DELEGATOR_ADDR, creation_num: "3"}},
              },
            },
          },
        } as unknown as Types.WriteSetChange,
      ],
      events: [
        {
          type: "0x1::coin::WithdrawEvent",
          guid: {account_address: DELEGATOR_ADDR, creation_number: "3"},
          sequence_number: "0",
          data: {amount: "5000000"},
        },
      ],
    });

    expect(getTransactionAmount(txn)).toBe(BigInt(5000000));
  });

  it("returns undefined for non-user transactions", () => {
    const txn = {
      type: "block_metadata_transaction",
      version: "1",
      hash: "0x",
      events: [],
      changes: [],
    } as unknown as Types.Transaction;

    expect(getTransactionAmount(txn)).toBe(undefined);
  });
});

describe("parseRawEventsForBalanceChanges", () => {
  const USDt_METADATA =
    "0x357b0b74bc833e95a115ad22604854d6b0fca151cecd94111770e5d6ffc9dc2b";
  const RECEIVER =
    "0xba59f5f436aa48ddddc6ba2b9da870a1fc11632999ac237a3a08fe6dbe0a819f";
  const STORE =
    "0xe27e8fc22a03ac8655580e1af33a41c9baffb72d21372274b268091cfb887c02";

  it("resolves USDt from hardcoded coins when Panora list is unavailable", () => {
    const txn = makeUserTransaction({
      events: [
        {
          type: "0x1::fungible_asset::Deposit",
          guid: {
            account_address: STORE,
            creation_number: "0",
          },
          sequence_number: "0",
          data: {store: STORE, amount: "1560000000"},
        },
      ],
      changes: [
        {
          type: "write_resource",
          address: STORE,
          state_key_hash: "0x",
          data: {
            type: "0x1::fungible_asset::FungibleStore",
            data: {
              balance: "1560000000",
              frozen: false,
              metadata: {inner: USDt_METADATA},
            },
          },
        } as unknown as Types.WriteSetChange,
        makeObjectCoreChange(
          STORE,
          RECEIVER,
        ) as unknown as Types.WriteSetChange,
      ],
    });

    const changes = parseRawEventsForBalanceChanges(txn, undefined, "mainnet");
    expect(changes).toHaveLength(1);
    expect(changes[0].address).toBe(RECEIVER);
    expect(changes[0].asset.symbol).toBe("USDt");
    expect(changes[0].asset.decimals).toBe(6);
    expect(changes[0].amount).toBe(BigInt(1560000000));
  });
});

// FEAT-TXN-003 — Balance Change tab loads indexer `fungible_asset_activities`
describe("TRANSACTION_BALANCE_CHANGES_QUERY", () => {
  it("uses bigint for transaction_version (Hasura rejects String)", () => {
    expect(TRANSACTION_BALANCE_CHANGES_QUERY).toMatch(
      /\$txn_version:\s*bigint!/,
    );
    expect(TRANSACTION_BALANCE_CHANGES_QUERY).not.toMatch(
      /\$txn_version:\s*String/,
    );
  });
});

// Covers FEAT-TXLIST-003 / FEAT-ACCOUNT-006 — Batched indexer balance-change parsing
describe("parseIndexerActivitiesForBalanceChanges", () => {
  const SENDER =
    "0x0000000000000000000000000000000000000000000000000000000000000aaa";
  const RECEIVER =
    "0x0000000000000000000000000000000000000000000000000000000000000bbb";
  const APT_FA =
    "0x000000000000000000000000000000000000000000000000000000000000000a";
  const USDt_METADATA =
    "0x357b0b74bc833e95a115ad22604854d6b0fca151cecd94111770e5d6ffc9dc2b";

  it("parses deposits and withdrawals, standardizes short FA IDs (0xa), and preserves event direction", () => {
    const changes = parseIndexerActivitiesForBalanceChanges(
      [
        {
          transaction_version: 100,
          amount: "500000000",
          asset_type: "0xa",
          owner_address: SENDER,
          type: "0x1::fungible_asset::Withdraw",
          metadata: {asset_type: "0xa", decimals: 8, symbol: "APT"},
        },
        {
          transaction_version: 100,
          amount: "100000000",
          asset_type: "0xa",
          owner_address: SENDER,
          type: "0x1::fungible_asset::Deposit",
          metadata: {asset_type: "0xa", decimals: 8, symbol: "APT"},
        },
        {
          transaction_version: 100,
          amount: "400000000",
          asset_type: "0xa",
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
          metadata: {asset_type: "0xa", decimals: 8, symbol: "APT"},
        },
      ],
      undefined,
      "mainnet",
    );

    expect(changes).toHaveLength(3);
    expect(changes[0]).toMatchObject({
      address: SENDER,
      amount: BigInt(-500000000),
      type: "Withdraw",
      asset: {id: APT_FA, symbol: "APT", decimals: 8, type: "v2"},
    });
    expect(changes[1]).toMatchObject({
      address: SENDER,
      amount: BigInt(100000000),
      type: "Deposit",
      asset: {id: APT_FA, symbol: "APT", decimals: 8, type: "v2"},
    });
    expect(changes[2]).toMatchObject({
      address: RECEIVER,
      amount: BigInt(400000000),
      type: "Deposit",
      asset: {id: APT_FA, symbol: "APT", decimals: 8, type: "v2"},
    });
  });

  it("resolves known tokens from hardcoded/Panora lists and falls back to indexer metadata for unknown tokens", () => {
    const unknownFa =
      "0x000000000000000000000000000000000000000000000000000000000000cafe";
    const changes = parseIndexerActivitiesForBalanceChanges(
      [
        {
          transaction_version: 101,
          amount: "2500000",
          asset_type: USDt_METADATA,
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
          metadata: {asset_type: USDt_METADATA, decimals: 6, symbol: "USDt"},
        },
        {
          transaction_version: 101,
          amount: "100",
          asset_type: unknownFa,
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
          metadata: {asset_type: unknownFa, decimals: 4, symbol: "CAFE"},
        },
        {
          transaction_version: 101,
          amount: "50",
          asset_type: "0x1::aptos_coin::AptosCoin",
          owner_address: RECEIVER,
          type: "0x1::coin::DepositEvent",
          metadata: null,
        },
      ],
      undefined,
      "mainnet",
    );

    const usdt = changes.find((c) => c.asset.symbol === "USDt");
    expect(usdt?.known).toBe(true);
    expect(usdt?.asset.decimals).toBe(6);

    const cafe = changes.find((c) => c.asset.symbol === "CAFE");
    expect(cafe?.known).toBe(false);
    expect(cafe?.asset.decimals).toBe(4);

    const coinApt = changes.find((c) => c.asset.type === "v1");
    expect(coinApt?.asset.id).toBe(APT_FA);
    expect(coinApt?.asset.symbol).toBe("APT");
    expect(coinApt?.amount).toBe(BigInt(50));
  });

  it("skips non-deposit/withdraw, missing fields, and invalid numeric amounts", () => {
    const changes = parseIndexerActivitiesForBalanceChanges(
      [
        {
          transaction_version: 102,
          amount: "not-a-number",
          asset_type: "0xa",
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
          metadata: null,
        },
        {
          transaction_version: 102,
          amount: "50",
          asset_type: "0xa",
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Frozen",
          metadata: null,
        },
        {
          transaction_version: 102,
          amount: null,
          asset_type: null,
          owner_address: null,
          type: "0x1::fungible_asset::Deposit",
          metadata: null,
        },
        {
          transaction_version: 102,
          amount: "10",
          asset_type: "",
          owner_address: RECEIVER,
          type: "0x1::fungible_asset::Deposit",
          metadata: null,
        },
      ],
      undefined,
      "mainnet",
    );

    expect(changes).toEqual([]);
  });
});
