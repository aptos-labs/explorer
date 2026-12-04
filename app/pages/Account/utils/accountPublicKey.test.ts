import {
  Account,
  AccountAddress,
  AnyPublicKey,
  MultiEd25519PublicKey,
  MultiKey,
  Secp256r1PublicKey,
  Serializer,
  SigningScheme,
  SigningSchemeInput,
} from "@aptos-labs/ts-sdk";
import {SlhDsaSha2128sPublicKey} from "@aptos-labs/ts-sdk/slh-dsa-sha2-128s";
import {sha3_256} from "@noble/hashes/sha3.js";
import {describe, expect, it} from "vitest";
// Covers FEAT-ACCOUNT-010 — Account public key inference & auth-key verification
import {
  extractAccountPublicKeyFromSignature,
  extractVerifiedAccountPublicKey,
  verifyAccountPublicKey,
} from "./accountPublicKey";

function bytesToHex(bytes: Uint8Array): string {
  return `0x${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")}`;
}

function sha3Hex(preimage: Uint8Array, scheme: number): string {
  const buf = new Uint8Array(preimage.length + 1);
  buf.set(preimage, 0);
  buf[preimage.length] = scheme;
  return bytesToHex(sha3_256(buf));
}

describe("FEAT-ACCOUNT-010 — extractAccountPublicKeyFromSignature & verifyAccountPublicKey", () => {
  it("extracts and verifies legacy ed25519_signature against authentication key", () => {
    const account = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const pkHex = account.publicKey.toString();
    const authKey = account.accountAddress.toStringLong();

    const sig = {
      type: "ed25519_signature",
      public_key: pkHex,
      signature: `0x${"11".repeat(64)}`,
    };

    const extracted = extractAccountPublicKeyFromSignature(sig);
    expect(extracted).toEqual({
      scheme: "Ed25519",
      keys: [{type: "ed25519", displayType: "Ed25519", value: pkHex}],
      derivedAuthenticationKey: authKey,
    });

    expect(verifyAccountPublicKey(extracted, authKey)).toEqual(extracted);
    expect(
      verifyAccountPublicKey(
        extracted,
        authKey.toUpperCase().replace(/^0X/, "0x"),
      ),
    ).toEqual(extracted);
  });

  it("handles single_sender flattened legacy Ed25519 and Multi-Ed25519 shapes", () => {
    const acc1 = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const acc2 = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });

    const flattenedEd = extractVerifiedAccountPublicKey(
      {
        type: "single_sender",
        public_key: acc1.publicKey.toString(),
        signature: `0x${"22".repeat(64)}`,
      },
      acc1.accountAddress.toStringLong(),
    );
    expect(flattenedEd?.scheme).toBe("Ed25519");
    expect(flattenedEd?.keys[0].value).toBe(acc1.publicKey.toString());

    const multiEd = new MultiEd25519PublicKey({
      publicKeys: [acc1.publicKey, acc2.publicKey],
      threshold: 2,
    });
    const flattenedMultiEd = extractVerifiedAccountPublicKey(
      {
        type: "single_sender",
        public_keys: [acc1.publicKey.toString(), acc2.publicKey.toString()],
        signatures: [`0x${"33".repeat(64)}`, `0x${"44".repeat(64)}`],
        threshold: 2,
        bitmap: "0xc0000000",
      },
      multiEd.authKey().toString(),
    );
    expect(flattenedMultiEd?.scheme).toBe("Multi-Ed25519");
    expect(flattenedMultiEd?.threshold).toBe(2);
    expect(flattenedMultiEd?.keys.map((k) => k.value)).toEqual([
      acc1.publicKey.toString(),
      acc2.publicKey.toString(),
    ]);
  });

  it("extracts and verifies legacy multi_ed25519_signature", () => {
    const k1 = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    }).publicKey;
    const k2 = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    }).publicKey;
    const k3 = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    }).publicKey;
    const multiEd = new MultiEd25519PublicKey({
      publicKeys: [k1, k2, k3],
      threshold: 2,
    });

    const sig = {
      type: "multi_ed25519_signature",
      public_keys: [k1.toString(), k2.toString(), k3.toString()],
      signatures: [],
      threshold: 2,
      bitmap: "0xc0000000",
    };

    const verified = extractVerifiedAccountPublicKey(
      sig,
      multiEd.authKey().toString(),
    );
    expect(verified?.scheme).toBe("Multi-Ed25519");
    expect(verified?.threshold).toBe(2);
    expect(verified?.keys).toHaveLength(3);

    // Wrong threshold changes derived authentication key and fails verification
    const wrongThresholdSig = {...sig, threshold: 3};
    expect(
      extractVerifiedAccountPublicKey(
        wrongThresholdSig,
        multiEd.authKey().toString(),
      ),
    ).toBeNull();
  });

  it("extracts and verifies unified SingleKey Ed25519, Secp256k1, and Secp256r1", () => {
    const singleEd = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const edRawHex = singleEd.publicKey.publicKey.toString();
    expect(
      extractVerifiedAccountPublicKey(
        {
          type: "single_sender",
          public_key: {type: "ed25519", value: edRawHex},
          signature: {type: "ed25519", value: `0x${"aa".repeat(64)}`},
        },
        singleEd.accountAddress.toStringLong(),
      ),
    ).toEqual({
      scheme: "Single Key",
      keys: [{type: "ed25519", displayType: "Ed25519", value: edRawHex}],
      derivedAuthenticationKey: singleEd.accountAddress.toStringLong(),
    });

    const secp256k1 = Account.generate({
      scheme: SigningSchemeInput.Secp256k1Ecdsa,
    });
    const k1Hex = secp256k1.publicKey.publicKey.toString();
    const k1Verified = extractVerifiedAccountPublicKey(
      {
        type: "single_key_signature",
        public_key: {type: "secp256k1_ecdsa", value: k1Hex},
        signature: {type: "secp256k1_ecdsa", value: `0x${"bb".repeat(64)}`},
      },
      secp256k1.accountAddress.toStringLong(),
    );
    expect(k1Verified?.keys[0]).toEqual({
      type: "secp256k1_ecdsa",
      displayType: "Secp256k1 ECDSA",
      value: k1Hex,
    });

    const r1Bytes = new Uint8Array(65);
    r1Bytes[0] = 0x04;
    r1Bytes[1] = 0x42;
    const r1Any = new AnyPublicKey(new Secp256r1PublicKey(r1Bytes));
    const r1Hex = bytesToHex(r1Bytes);
    const r1Verified = extractVerifiedAccountPublicKey(
      {
        type: "single_sender",
        public_key: {type: "secp256r1_ecdsa", value: r1Hex},
        signature: {type: "webauthn", value: "0x1234"},
      },
      r1Any.authKey().toString(),
    );
    expect(r1Verified?.keys[0]).toEqual({
      type: "secp256r1_ecdsa",
      displayType: "Secp256r1 ECDSA",
      value: r1Hex,
    });
  });

  it("extracts and verifies Keyless and Federated Keyless SingleKey public keys", () => {
    const keylessSerializer = new Serializer();
    keylessSerializer.serializeStr("https://accounts.google.com");
    keylessSerializer.serializeBytes(new Uint8Array(32).fill(0xab));
    const keylessBcs = keylessSerializer.toUint8Array();

    const expectedKeylessPreimage = new Serializer();
    expectedKeylessPreimage.serializeU32AsUleb128(3);
    expectedKeylessPreimage.serializeFixedBytes(keylessBcs);
    const expectedKeylessAuthKey = sha3Hex(
      expectedKeylessPreimage.toUint8Array(),
      SigningScheme.SingleKey,
    );

    const keylessVerified = extractVerifiedAccountPublicKey(
      {
        type: "single_sender",
        public_key: {type: "keyless", value: bytesToHex(keylessBcs)},
        signature: {type: "keyless", value: "0x1234"},
      },
      expectedKeylessAuthKey,
    );
    expect(keylessVerified?.keys[0]).toEqual({
      type: "keyless",
      displayType: "Keyless",
      value: bytesToHex(keylessBcs),
    });

    const jwkAddr = AccountAddress.from(
      "0x000000000000000000000000000000000000000000000000000000000000cafe",
    );
    const fedSerializer = new Serializer();
    jwkAddr.serialize(fedSerializer);
    fedSerializer.serializeFixedBytes(keylessBcs);
    const fedBcs = fedSerializer.toUint8Array();

    const expectedFedPreimage = new Serializer();
    expectedFedPreimage.serializeU32AsUleb128(4);
    expectedFedPreimage.serializeFixedBytes(fedBcs);
    const expectedFedAuthKey = sha3Hex(
      expectedFedPreimage.toUint8Array(),
      SigningScheme.SingleKey,
    );

    const fedVerified = extractVerifiedAccountPublicKey(
      {
        type: "single_sender",
        public_key: {type: "federated_keyless", value: bytesToHex(fedBcs)},
        signature: {type: "keyless", value: "0x1234"},
      },
      expectedFedAuthKey,
    );
    expect(fedVerified?.keys[0]).toEqual({
      type: "federated_keyless",
      displayType: "Federated Keyless",
      value: bytesToHex(fedBcs),
    });
  });

  it("extracts and verifies post-quantum SLH-DSA-SHA2-128s public keys (REST and SDK type names)", () => {
    const pqBytes = new Uint8Array(32).fill(0x7e);
    const pqPublicKey = new SlhDsaSha2128sPublicKey(pqBytes);
    const pqAnyPublicKey = new AnyPublicKey(pqPublicKey);
    const pqHex = pqPublicKey.toString();
    const expectedAuthKey = pqAnyPublicKey.authKey().toString();

    for (const rawType of ["slh_dsa__sha2_128s", "slh_dsa_sha2_128s"]) {
      const verified = extractVerifiedAccountPublicKey(
        {
          type: "single_sender",
          public_key: {type: rawType, value: pqHex},
          signature: {type: rawType, value: "0xabcd"},
        },
        expectedAuthKey,
      );
      expect(verified).toEqual({
        scheme: "Single Key",
        keys: [{type: rawType, displayType: "SLH-DSA-SHA2-128s", value: pqHex}],
        derivedAuthenticationKey: expectedAuthKey,
      });
    }

    // Also verify a mixed Ed25519 + SLH-DSA MultiKey against ts-sdk's MultiKey.authKey()
    const edAccount = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const mixedMultiKey = new MultiKey({
      publicKeys: [edAccount.publicKey, pqAnyPublicKey],
      signaturesRequired: 2,
    });
    const verifiedMixed = extractVerifiedAccountPublicKey(
      {
        type: "multi_key_signature",
        public_keys: [
          {type: "ed25519", value: edAccount.publicKey.publicKey.toString()},
          {type: "slh_dsa__sha2_128s", value: pqHex},
        ],
        signatures: [],
        signatures_required: 2,
      },
      mixedMultiKey.authKey().toString(),
    );
    expect(verifiedMixed).toEqual({
      scheme: "MultiKey",
      threshold: 2,
      keys: [
        {
          type: "ed25519",
          displayType: "Ed25519",
          value: edAccount.publicKey.publicKey.toString(),
        },
        {
          type: "slh_dsa__sha2_128s",
          displayType: "SLH-DSA-SHA2-128s",
          value: pqHex,
        },
      ],
      derivedAuthenticationKey: mixedMultiKey.authKey().toString(),
    });
  });

  it("extracts and verifies MultiKey accounts and unwraps fee-payer / multi-agent wrappers", () => {
    const skEd = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const skSecp = Account.generate({
      scheme: SigningSchemeInput.Secp256k1Ecdsa,
    });
    const mk = new MultiKey({
      publicKeys: [skEd.publicKey, skSecp.publicKey],
      signaturesRequired: 2,
    });

    const mkSender = {
      type: "multi_key_signature",
      public_keys: [
        {type: "ed25519", value: skEd.publicKey.publicKey.toString()},
        {type: "secp256k1_ecdsa", value: skSecp.publicKey.publicKey.toString()},
      ],
      signatures: [],
      signatures_required: 2,
    };

    const feePayerSig = {
      type: "fee_payer_signature",
      fee_payer_address: "0xfee",
      sender: mkSender,
      secondary_signer_addresses: [],
      secondary_signers: [],
      fee_payer_signer: {
        type: "ed25519_signature",
        public_key: `0x${"99".repeat(32)}`,
        signature: `0x${"88".repeat(64)}`,
      },
    };

    const verified = extractVerifiedAccountPublicKey(
      feePayerSig,
      mk.authKey().toString(),
    );
    expect(verified?.scheme).toBe("MultiKey");
    expect(verified?.threshold).toBe(2);
    expect(verified?.keys).toEqual([
      {
        type: "ed25519",
        displayType: "Ed25519",
        value: skEd.publicKey.publicKey.toString(),
      },
      {
        type: "secp256k1_ecdsa",
        displayType: "Secp256k1 ECDSA",
        value: skSecp.publicKey.publicKey.toString(),
      },
    ]);

    // Multi-agent unwrap works identically
    const multiAgentSig = {
      type: "multi_agent_signature",
      sender: mkSender,
      secondary_signer_addresses: [],
      secondary_signers: [],
    };
    expect(
      extractVerifiedAccountPublicKey(multiAgentSig, mk.authKey().toString()),
    ).toEqual(verified);
  });

  it("returns null when the authentication key does not match (e.g. rotated key not yet recorded on-chain)", () => {
    const oldAccount = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });
    const newAccount = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: true,
    });

    const oldTxSig = {
      type: "ed25519_signature",
      public_key: oldAccount.publicKey.toString(),
      signature: `0x${"11".repeat(64)}`,
    };

    // Account rotated its authentication_key on-chain to newAccount's auth key,
    // but the latest transaction was still signed by oldAccount's key.
    expect(
      extractVerifiedAccountPublicKey(
        oldTxSig,
        newAccount.accountAddress.toStringLong(),
      ),
    ).toBeNull();
  });

  it("returns verified public key for a rotated account once it signs with the new key", () => {
    const newKey = Account.generate({
      scheme: SigningSchemeInput.Secp256k1Ecdsa,
    });
    const rotatedAuthKey = newKey.accountAddress.toStringLong();

    const sig = {
      type: "single_sender",
      public_key: {
        type: "secp256k1_ecdsa",
        value: newKey.publicKey.publicKey.toString(),
      },
      signature: {type: "secp256k1_ecdsa", value: `0x${"cc".repeat(64)}`},
    };

    const verified = extractVerifiedAccountPublicKey(sig, rotatedAuthKey);
    expect(verified?.keys[0].value).toBe(newKey.publicKey.publicKey.toString());
  });

  it("returns null for unsupported, malformed, or abstract signatures", () => {
    expect(extractAccountPublicKeyFromSignature(undefined)).toBeNull();
    expect(extractAccountPublicKeyFromSignature(null)).toBeNull();
    expect(
      extractAccountPublicKeyFromSignature({type: "no_account_signature"}),
    ).toBeNull();
    expect(
      extractAccountPublicKeyFromSignature({
        type: "abstract_signature",
        function_info: "0x1::aa::authenticate",
        auth_data: {},
      }),
    ).toBeNull();
    expect(
      extractAccountPublicKeyFromSignature({
        type: "single_sender",
        public_key: {type: "future_unknown_key", value: `0x${"aa".repeat(32)}`},
      }),
    ).toBeNull();
    expect(
      extractAccountPublicKeyFromSignature({
        type: "ed25519_signature",
        public_key: "0x1234", // wrong length
      }),
    ).toBeNull();
    expect(
      extractAccountPublicKeyFromSignature({
        type: "ed25519_signature",
        public_key: "not-hex",
      }),
    ).toBeNull();
  });
});
