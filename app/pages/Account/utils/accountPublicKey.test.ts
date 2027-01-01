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
import {MlDsa44PublicKey} from "@aptos-labs/ts-sdk/ml-dsa-44";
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

  it("extracts and verifies post-quantum ML-DSA-44 public keys against aptos-core vectors (SingleKey and MultiKey)", () => {
    // Authoritative aptos-core test vector from types/test_vectors/ml_dsa_44_signed_txn_vectors.json
    const mlDsa44PublicKeyHex =
      "0xd7b2b47254aae0db45e7930d4a98d2c97d8f1397d1789dafa17024b316e9bec94fc9946d42f19b79a7413bbaa33e7149cb42ed5115693ac041facb988adeb5fe0e1d8631184995b592c397d2294e2e14f90aa414ba3826899ac43f4cccacbc26e9a832b95118d5cb433cbef9660b00138e0817f61e762ca274c36ad554eb22aac1162e4ab01acba1e38c4efd8f80b65b333d0f72e55dfe71ce9c1ebb9889e7c56106c0fd73803a2aecfeafded7aa3cb2ceda54d12bd8cd36a78cf975943b47abd25e880ac452e5742ed1e8d1a82afa86e590c758c15ae4d2840d92bca1a5090f40496597fca7d8b9513f1a1bda6e950aaa98de467507d4a4f5a4f0599216582c3572f62eda8905ab3581670c4a02777a33e0ca7295fd8f4ff6d1a0a3a7683d65f5f5f7fc60da023e826c5f92144c02f7d1ba1075987553ea9367fcd76d990b7fa99cd45afdb8836d43e459f5187df058479709a01ea6835935fa70460990cd3dc1ba401ba94bab1dde41ac67ab3319dcaca06048d4c4eef27ee13a9c17d0538f430f2d642dc2415660de78877d8d8abc72523978c042e4285f4319846c44126242976844c10e556ba215b5a719e59d0c6b2a96d39859071fdcc2cde7524a7bedae54e85b318e854e8fe2b2f3edfac9719128270aafd1e5044c3a4fdafd9ff31f90784b8e8e4596144a0daf586511d3d9962b9ea95af197b4e5fc60f2b1ed15de3a5bef5f89bdc79d91051d9b2816e74fa54531efdc1cbe74d448857f476bcd58f21c0b653b3b76a4e076a6559a302718555cc63f74859aabab925f023861ca8cd0f7badb2871f67d55326d7451135ad45f4a1ba69118fbb2c8a30eec9392ef3f977066c9add5c710cc647b1514d217d958c7017c3e90fd20c04e674b90486e9370a31a001d32f473979e4906749e7e477fa0b74508f8a5f2378312b83c25bd388ca0b0fff7478baf42b71667edaac97c46b129643e586e5b055a0c211946d4f36e675bed5860fa042a315d9826164d6a9237c35a5fbf495490a5bd4df248b95c4aae7784b605673166ac4245b5b4b082a09e9323e62f2078c5b76783446defd736ad3a3702d49b089844900a61833397bc4419b30d7a97a0b387c1911474c4d41b53e32a977acb6f0ea75db65bb39e59e701e76957def6f2d44559c31a77122b5204e3b5c219f1688b14ed0bc0b801b3e6e82dcd43e9c0e9f41744cd9815bd1bc8820d8bb123f04facd1b1b685dd5a2b1b8dbbf3ed933670f095a180b4f192d08b10b8fabbdfcc2b24518e32eea0a5e0c904ca844780083f3b0cd2d0b8b6af67bc355b9494025dc7b0a78fa80e3a2dbfeb51328851d6078198e9493651ae787ec0251f922ba30e9f51df62a6d72784cf3dd205393176dfa324a512bd94970a36dd34a514a86791f0eb36f0145b09ab64651b4a0313b299611a2a1c48891627598768a3114060ba4443486df51522a1ce88b30985c216f8e6ed178dd567b304a0d4cafba882a28342f17a9aa26ae58db630083d2c358fdf566c3f5d62a428567bc9ea8ce95caa0f35474b0bfa8f339a250ab4dfcf2083be8eefbc1055e18fe15370eecb260566d83ff06b211aaec43ca29b54ccd00f8815a2465ef0b46515cc7e41f3124f09efff739309ab58b29a1459a00bce5038e938c9678f72eb0e4ee5fdaae66d9f8573fc97fc42b4959f4bf8b61d78433e86b0335d6e9191c4d8bf487b3905c108cfd6ac24b0ceb7dcb7cf51f84d0ed687b95eaeb1c533c06f0d97023d92a70825837b59ba6cb7d4e56b0a87c203862ae8f315ba5925e8edefa679369a2202766151f16a965f9f81ece76cc070b55869e4db9784cf05c830b3242c8312";
    const expectedSingleKeyAddress =
      "0x044c40b6eb07f92061b21e81ccad59af7431cc5c16f9d87cc4f4a38bf8831373";
    const ed25519PublicKeyHex =
      "0x2543b92ff1095511476adc8369db6ddc933665a11978dda1404ee1066ca9559d";
    const expectedMultiKeyAddress =
      "0x5389dedb78862bd56dfab7458c2ce289d19273207526ac9408b570b995af4bcb";

    // Cross-check the aptos-core vector against @aptos-labs/ts-sdk/ml-dsa-44
    const vectorSdkAnyPublicKey = new AnyPublicKey(
      new MlDsa44PublicKey(mlDsa44PublicKeyHex),
    );
    expect(vectorSdkAnyPublicKey.authKey().toString()).toBe(
      expectedSingleKeyAddress,
    );

    for (const rawType of ["ml_dsa44", "ml_dsa_44"]) {
      const verified = extractVerifiedAccountPublicKey(
        {
          type: "single_sender",
          public_key: {type: rawType, value: mlDsa44PublicKeyHex},
          signature: {type: rawType, value: "0xabcd"},
        },
        expectedSingleKeyAddress,
      );
      expect(verified).toEqual({
        scheme: "Single Key",
        keys: [
          {
            type: rawType,
            displayType: "ML-DSA-44",
            value: mlDsa44PublicKeyHex,
          },
        ],
        derivedAuthenticationKey: expectedSingleKeyAddress,
      });
    }

    // 2-of-2 MultiKey [Ed25519 (index 0), ML-DSA-44 (index 1)] against aptos-core vector
    const verifiedMultiKey = extractVerifiedAccountPublicKey(
      {
        type: "multi_key_signature",
        public_keys: [
          {type: "ed25519", value: ed25519PublicKeyHex},
          {type: "ml_dsa44", value: mlDsa44PublicKeyHex},
        ],
        signatures: [],
        signatures_required: 2,
      },
      expectedMultiKeyAddress,
    );
    expect(verifiedMultiKey).toEqual({
      scheme: "MultiKey",
      threshold: 2,
      keys: [
        {
          type: "ed25519",
          displayType: "Ed25519",
          value: ed25519PublicKeyHex,
        },
        {
          type: "ml_dsa44",
          displayType: "ML-DSA-44",
          value: mlDsa44PublicKeyHex,
        },
      ],
      derivedAuthenticationKey: expectedMultiKeyAddress,
    });

    // Also verify freshly generated SingleKey & mixed Ed25519 + ML-DSA-44 MultiKey
    // against @aptos-labs/ts-sdk/ml-dsa-44's authKey()
    const generatedMlDsa = Account.generate({
      scheme: SigningSchemeInput.MlDsa44,
    });
    const generatedMlDsaRawHex = generatedMlDsa.publicKey.publicKey.toString();
    expect(
      extractVerifiedAccountPublicKey(
        {
          type: "single_sender",
          public_key: {type: "ml_dsa_44", value: generatedMlDsaRawHex},
          signature: {type: "ml_dsa_44", value: "0xabcd"},
        },
        generatedMlDsa.accountAddress.toStringLong(),
      ),
    ).toEqual({
      scheme: "Single Key",
      keys: [
        {
          type: "ml_dsa_44",
          displayType: "ML-DSA-44",
          value: generatedMlDsaRawHex,
        },
      ],
      derivedAuthenticationKey: generatedMlDsa.accountAddress.toStringLong(),
    });

    const edAccount = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const generatedMultiKey = new MultiKey({
      publicKeys: [edAccount.publicKey, generatedMlDsa.publicKey],
      signaturesRequired: 2,
    });
    expect(
      extractVerifiedAccountPublicKey(
        {
          type: "multi_key_signature",
          public_keys: [
            {type: "ed25519", value: edAccount.publicKey.publicKey.toString()},
            {type: "ml_dsa44", value: generatedMlDsaRawHex},
          ],
          signatures: [],
          signatures_required: 2,
        },
        generatedMultiKey.authKey().toString(),
      ),
    ).toEqual({
      scheme: "MultiKey",
      threshold: 2,
      keys: [
        {
          type: "ed25519",
          displayType: "Ed25519",
          value: edAccount.publicKey.publicKey.toString(),
        },
        {
          type: "ml_dsa44",
          displayType: "ML-DSA-44",
          value: generatedMlDsaRawHex,
        },
      ],
      derivedAuthenticationKey: generatedMultiKey.authKey().toString(),
    });

    // Exact 1,312-byte length validation: reject 1,311-byte and 1,313-byte payloads
    for (const wrongLen of [32, 1311, 1313]) {
      expect(
        extractAccountPublicKeyFromSignature({
          type: "single_sender",
          public_key: {
            type: "ml_dsa44",
            value: `0x${"aa".repeat(wrongLen)}`,
          },
          signature: {type: "ml_dsa44", value: "0xabcd"},
        }),
      ).toBeNull();
    }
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

  it("verifies greg.apt mainnet Ed25519 public key against on-chain authentication key", () => {
    const gregAddress =
      "0xc67545d6f3d36ed01efc9b28cbfd0c1ae326d5d262dd077a29539bcee0edce9e";
    const gregPublicKey =
      "0xfc0947a61275f90ed089e1584143362eb236b11d72f901b8c2a5ca546f7fa34f";

    const verified = extractVerifiedAccountPublicKey(
      {
        type: "ed25519_signature",
        public_key: gregPublicKey,
        signature:
          "0x9bbabac2c0f0f095b683011d2c522c0d293058401b4412aa773ca142d67b7757a4d9fd092f8b58b30b949f4c480cbd387f42d6d5728b07dca513e0879c3bf609",
      },
      gregAddress,
    );
    expect(verified).toEqual({
      scheme: "Ed25519",
      keys: [{type: "ed25519", displayType: "Ed25519", value: gregPublicKey}],
      derivedAuthenticationKey: gregAddress,
    });
  });

  it("extracts and verifies flat indexer-reconstructed single_key_signature payloads", () => {
    const singleEd = Account.generate({
      scheme: SigningSchemeInput.Ed25519,
      legacy: false,
    });
    const edRawHex = singleEd.publicKey.publicKey.toString();

    const verified = extractVerifiedAccountPublicKey(
      {
        type: "single_key_signature",
        public_key: edRawHex,
        public_key_type: "ed25519",
        any_signature_type: "ed25519",
        signature: `0x${"aa".repeat(64)}`,
      },
      singleEd.accountAddress.toStringLong(),
    );
    expect(verified).toEqual({
      scheme: "Single Key",
      keys: [{type: "ed25519", displayType: "Ed25519", value: edRawHex}],
      derivedAuthenticationKey: singleEd.accountAddress.toStringLong(),
    });
  });
});
