import {describe, expect, it} from "vitest";
// Covers FEAT-ACCOUNT-010 — Info Tab key type identification
import {
  extractAccountKeyTypeFromSignature,
  extractAuthenticatorForAccount,
  humanizeInnerKeyType,
  unwrapSenderAuthenticator,
} from "./accountKeyType";

const ed25519Account = {
  type: "ed25519_signature",
  public_key:
    "0x8d2a6dc60eaeacf89cba9e53db787d77165c63be218175c24009252eaf57c513",
  signature:
    "0x19ad346523d83bd0626aaf8e6910c4ec1f54f124eb6fefc2fdd004619e54a281ca4ae756675d331458bd968a1cf7a42263fc6fe1aebe0cd91d041bd291355503",
};

describe("humanizeInnerKeyType", () => {
  it("maps known scheme strings to friendly labels", () => {
    expect(humanizeInnerKeyType("ed25519")).toBe("Ed25519");
    expect(humanizeInnerKeyType("secp256k1_ecdsa")).toBe("Secp256k1 ECDSA");
    expect(humanizeInnerKeyType("secp256r1_ecdsa")).toBe("Secp256r1 ECDSA");
    expect(humanizeInnerKeyType("keyless")).toBe("Keyless");
    expect(humanizeInnerKeyType("federated_keyless")).toBe("Federated Keyless");
    expect(humanizeInnerKeyType("slh_dsa__sha2_128s")).toBe(
      "SLH-DSA-SHA2-128s",
    );
    expect(humanizeInnerKeyType("slh_dsa_sha2_128s")).toBe("SLH-DSA-SHA2-128s");
    expect(humanizeInnerKeyType("ml_dsa44")).toBe("ML-DSA-44");
    expect(humanizeInnerKeyType("ml_dsa_44")).toBe("ML-DSA-44");
    expect(humanizeInnerKeyType("ml_dsa65")).toBe("ML-DSA-65");
    expect(humanizeInnerKeyType("ml_dsa87")).toBe("ML-DSA-87");
  });

  it("falls back to a humanized version of unknown types", () => {
    expect(humanizeInnerKeyType("some_future_scheme")).toBe(
      "some future scheme",
    );
  });
});

describe("unwrapSenderAuthenticator", () => {
  it("returns the inner sender authenticator for multi_agent_signature", () => {
    const sig = {
      type: "multi_agent_signature",
      sender: ed25519Account,
      secondary_signer_addresses: [],
      secondary_signers: [],
    };
    expect(unwrapSenderAuthenticator(sig)).toEqual(ed25519Account);
  });

  it("returns the inner sender authenticator for fee_payer_signature", () => {
    const sig = {
      type: "fee_payer_signature",
      fee_payer_address: "0xabc",
      sender: ed25519Account,
      secondary_signer_addresses: [],
      secondary_signers: [],
      fee_payer_signer: ed25519Account,
    };
    expect(unwrapSenderAuthenticator(sig)).toEqual(ed25519Account);
  });

  it("returns the input untouched for top-level authenticators", () => {
    expect(unwrapSenderAuthenticator(ed25519Account)).toEqual(ed25519Account);
  });

  it("returns the input untouched when not an object", () => {
    expect(unwrapSenderAuthenticator(undefined)).toBeUndefined();
    expect(unwrapSenderAuthenticator(null)).toBeNull();
  });
});

describe("extractAccountKeyTypeFromSignature", () => {
  it("classifies legacy ed25519_signature", () => {
    expect(extractAccountKeyTypeFromSignature(ed25519Account)).toEqual({
      scheme: "Ed25519",
      rawType: "ed25519_signature",
    });
  });

  it("classifies legacy multi_ed25519_signature with threshold and key count", () => {
    const sig = {
      type: "multi_ed25519_signature",
      public_keys: ["0xaa", "0xbb", "0xcc"],
      signatures: ["0x11", "0x22"],
      threshold: 2,
      bitmap: "0x03",
    };
    expect(extractAccountKeyTypeFromSignature(sig)).toEqual({
      scheme: "Multi-Ed25519",
      rawType: "multi_ed25519_signature",
      subKeys: [
        {type: "ed25519", display: "Ed25519"},
        {type: "ed25519", display: "Ed25519"},
        {type: "ed25519", display: "Ed25519"},
      ],
      signaturesRequired: 2,
      totalKeys: 3,
    });
  });

  it("classifies single_sender SingleKey variants by inner public_key type", () => {
    const sig = {
      type: "single_sender",
      public_key: {
        type: "secp256k1_ecdsa",
        value: "0x049b...",
      },
      signature: {
        type: "secp256k1_ecdsa",
        value: "0x357a...",
      },
    };
    expect(extractAccountKeyTypeFromSignature(sig)).toEqual({
      scheme: "Single Key",
      innerType: "Secp256k1 ECDSA",
      rawType: "single_sender",
      subKeys: [{type: "secp256k1_ecdsa", display: "Secp256k1 ECDSA"}],
      totalKeys: 1,
    });
  });

  it("classifies single_sender Ed25519 SingleKey", () => {
    const sig = {
      type: "single_sender",
      public_key: {type: "ed25519", value: "0xaa"},
      signature: {type: "ed25519", value: "0xbb"},
    };
    const result = extractAccountKeyTypeFromSignature(sig);
    expect(result?.scheme).toBe("Single Key");
    expect(result?.innerType).toBe("Ed25519");
  });

  it("classifies single_sender MultiKey with mixed sub-key types", () => {
    const sig = {
      type: "single_sender",
      public_keys: [
        {type: "ed25519", value: "0xaa"},
        {type: "secp256k1_ecdsa", value: "0xbb"},
        {type: "keyless", value: "0xcc"},
      ],
      signatures: [
        {index: 0, signature: {type: "ed25519", value: "0x11"}},
        {index: 1, signature: {type: "secp256k1_ecdsa", value: "0x22"}},
      ],
      signatures_required: 2,
    };
    expect(extractAccountKeyTypeFromSignature(sig)).toEqual({
      scheme: "MultiKey",
      rawType: "single_sender",
      subKeys: [
        {type: "ed25519", display: "Ed25519"},
        {type: "secp256k1_ecdsa", display: "Secp256k1 ECDSA"},
        {type: "keyless", display: "Keyless"},
      ],
      signaturesRequired: 2,
      totalKeys: 3,
    });
  });

  it("unwraps multi_agent_signature.sender before classifying", () => {
    const sig = {
      type: "multi_agent_signature",
      sender: ed25519Account,
      secondary_signer_addresses: [],
      secondary_signers: [],
    };
    const result = extractAccountKeyTypeFromSignature(sig);
    expect(result?.scheme).toBe("Ed25519");
    expect(result?.rawType).toBe("ed25519_signature");
  });

  it("unwraps fee_payer_signature.sender before classifying", () => {
    const sig = {
      type: "fee_payer_signature",
      fee_payer_address: "0xfee",
      sender: {
        type: "single_sender",
        public_key: {type: "keyless", value: "0xkk"},
        signature: {type: "keyless", value: "0xss"},
      },
      secondary_signer_addresses: [],
      secondary_signers: [],
      fee_payer_signer: ed25519Account,
    };
    const result = extractAccountKeyTypeFromSignature(sig);
    expect(result?.scheme).toBe("Single Key");
    expect(result?.innerType).toBe("Keyless");
  });

  it("unwraps fee_payer_signature.sender with single_key_signature SLH-DSA-SHA2-128s", () => {
    const sig = {
      type: "fee_payer_signature",
      fee_payer_address: "0xfee",
      sender: {
        type: "single_key_signature",
        public_key: {type: "slh_dsa__sha2_128s", value: "0xpq"},
        signature: {type: "slh_dsa__sha2_128s", value: "0xsig"},
      },
      secondary_signer_addresses: [],
      secondary_signers: [],
      fee_payer_signer: ed25519Account,
    };
    const result = extractAccountKeyTypeFromSignature(sig);
    expect(result?.scheme).toBe("Single Key");
    expect(result?.innerType).toBe("SLH-DSA-SHA2-128s");
  });

  it("classifies ML-DSA-44 SingleKey and MultiKey authenticators (ml_dsa44 and ml_dsa_44)", () => {
    for (const rawType of ["ml_dsa44", "ml_dsa_44"]) {
      const single = extractAccountKeyTypeFromSignature({
        type: "single_sender",
        public_key: {type: rawType, value: "0xml"},
        signature: {type: rawType, value: "0xsig"},
      });
      expect(single).toEqual({
        scheme: "Single Key",
        innerType: "ML-DSA-44",
        rawType: "single_sender",
        subKeys: [{type: rawType, display: "ML-DSA-44"}],
        totalKeys: 1,
      });
    }

    const multi = extractAccountKeyTypeFromSignature({
      type: "single_sender",
      public_keys: [
        {type: "ed25519", value: "0xaa"},
        {type: "ml_dsa44", value: "0xbb"},
      ],
      signatures: [],
      signatures_required: 2,
    });
    expect(multi).toEqual({
      scheme: "MultiKey",
      rawType: "single_sender",
      subKeys: [
        {type: "ed25519", display: "Ed25519"},
        {type: "ml_dsa44", display: "ML-DSA-44"},
      ],
      signaturesRequired: 2,
      totalKeys: 2,
    });
  });

  it("returns null for unrecognized or missing signature shapes", () => {
    expect(extractAccountKeyTypeFromSignature(undefined)).toBeNull();
    expect(extractAccountKeyTypeFromSignature(null)).toBeNull();
    expect(extractAccountKeyTypeFromSignature({})).toBeNull();
    expect(
      extractAccountKeyTypeFromSignature({type: "future_unknown_scheme"}),
    ).toBeNull();
  });

  it("classifies greg.apt mainnet legacy ed25519_signature", () => {
    const gregSig = {
      type: "ed25519_signature",
      public_key:
        "0xfc0947a61275f90ed089e1584143362eb236b11d72f901b8c2a5ca546f7fa34f",
      signature:
        "0x9bbabac2c0f0f095b683011d2c522c0d293058401b4412aa773ca142d67b7757a4d9fd092f8b58b30b949f4c480cbd387f42d6d5728b07dca513e0879c3bf609",
    };
    expect(extractAccountKeyTypeFromSignature(gregSig)).toEqual({
      scheme: "Ed25519",
      rawType: "ed25519_signature",
    });
  });

  it("classifies flattened single_sender legacy Ed25519 and Multi-Ed25519", () => {
    expect(
      extractAccountKeyTypeFromSignature({
        type: "single_sender",
        public_key:
          "0xfc0947a61275f90ed089e1584143362eb236b11d72f901b8c2a5ca546f7fa34f",
        signature: "0x11",
      }),
    ).toEqual({
      scheme: "Ed25519",
      rawType: "single_sender",
    });

    expect(
      extractAccountKeyTypeFromSignature({
        type: "single_sender",
        public_keys: ["0xaa", "0xbb"],
        signatures: ["0x11", "0x22"],
        threshold: 2,
        bitmap: "0xc0000000",
      }),
    ).toEqual({
      scheme: "Multi-Ed25519",
      rawType: "single_sender",
      subKeys: [
        {type: "ed25519", display: "Ed25519"},
        {type: "ed25519", display: "Ed25519"},
      ],
      signaturesRequired: 2,
      totalKeys: 2,
    });
  });

  it("unwraps wrapped single_sender.sender objects", () => {
    const wrapped = {
      type: "single_sender",
      sender: {
        type: "single_key_signature",
        public_key: {type: "federated_keyless", value: "0xaa"},
        signature: {type: "keyless", value: "0xbb"},
      },
    };
    expect(extractAccountKeyTypeFromSignature(wrapped)).toEqual({
      scheme: "Single Key",
      innerType: "Federated Keyless",
      rawType: "single_key_signature",
      subKeys: [{type: "federated_keyless", display: "Federated Keyless"}],
      totalKeys: 1,
    });
  });

  it("detects Passkey / WebAuthn on Secp256r1 SingleKey signatures", () => {
    for (const sigType of ["web_authn", "webauthn"]) {
      expect(
        extractAccountKeyTypeFromSignature({
          type: "single_sender",
          public_key: {type: "secp256r1_ecdsa", value: "0x04aa"},
          signature: {type: sigType, value: "0xbb"},
        }),
      ).toEqual({
        scheme: "Single Key",
        innerType: "Passkey / Secp256r1 ECDSA",
        rawType: "single_sender",
        subKeys: [{type: "secp256r1_ecdsa", display: "Secp256r1 ECDSA"}],
        totalKeys: 1,
      });
    }
  });

  it("classifies abstract_signature and flattened single_sender DAA / Account Abstraction", () => {
    expect(
      extractAccountKeyTypeFromSignature({
        type: "abstract_signature",
        function_info:
          "0000000000000000000000000000000000000000000000000000000000000001::solana_derivable_account::authenticate",
        auth_data: "0x1234",
      }),
    ).toEqual({
      scheme: "Derivable Account Abstraction",
      innerType: "Solana",
      rawType: "abstract_signature",
    });

    expect(
      extractAccountKeyTypeFromSignature({
        type: "single_sender",
        function_info: "0x1::ethereum_derivable_account::authenticate",
        auth_data: "0x5678",
      }),
    ).toEqual({
      scheme: "Derivable Account Abstraction",
      innerType: "Ethereum",
      rawType: "single_sender",
    });

    expect(
      extractAccountKeyTypeFromSignature({
        type: "fee_payer_signature",
        fee_payer_address: "0xfee",
        sender: {
          type: "abstract_signature",
          function_info: "0x1::sui_derivable_account::authenticate",
          auth_data: "0x9999",
        },
        secondary_signer_addresses: [],
        secondary_signers: [],
        fee_payer_signer: ed25519Account,
      }),
    ).toEqual({
      scheme: "Derivable Account Abstraction",
      innerType: "Sui",
      rawType: "abstract_signature",
    });

    expect(
      extractAccountKeyTypeFromSignature({
        type: "abstract_signature",
        function_info:
          "0x0000000000000000000000000000000000000000000000000000000000000001::custom_aa::authenticate",
        auth_data: "0xabcd",
      }),
    ).toEqual({
      scheme: "Account Abstraction",
      innerType: "0x1::custom_aa::authenticate",
      rawType: "abstract_signature",
    });

    expect(
      extractAccountKeyTypeFromSignature({
        type: "abstract_signature",
      }),
    ).toEqual({
      scheme: "Account Abstraction",
      rawType: "abstract_signature",
    });
  });

  it("classifies no_account_signature and empty flattened single_sender", () => {
    expect(
      extractAccountKeyTypeFromSignature({type: "no_account_signature"}),
    ).toEqual({
      scheme: "No Account Signature",
      rawType: "no_account_signature",
    });

    expect(extractAccountKeyTypeFromSignature({type: "single_sender"})).toEqual(
      {
        scheme: "No Account Signature",
        rawType: "single_sender",
      },
    );
  });

  it("classifies flat indexer-reconstructed single_key_signature and multi_key_signature rows", () => {
    expect(
      extractAccountKeyTypeFromSignature({
        type: "single_key_signature",
        public_key: "0xaedce6ed",
        public_key_type: "ed25519",
        any_signature_type: "ed25519",
        signature: "0x4a5b",
      }),
    ).toEqual({
      scheme: "Single Key",
      innerType: "Ed25519",
      rawType: "single_key_signature",
      subKeys: [{type: "ed25519", display: "Ed25519"}],
      totalKeys: 1,
    });

    expect(
      extractAccountKeyTypeFromSignature({
        type: "multi_key_signature",
        public_key: "0x1b68",
        public_key_type: "keyless",
        any_signature_type: "keyless",
        threshold: 2,
      }),
    ).toEqual({
      scheme: "MultiKey",
      rawType: "multi_key_signature",
      subKeys: [{type: "keyless", display: "Keyless"}],
      signaturesRequired: 2,
    });
  });

  it("classifies direct secp256k1_ecdsa_signature", () => {
    expect(
      extractAccountKeyTypeFromSignature({
        type: "secp256k1_ecdsa_signature",
        public_key: "0x04aa",
        signature: "0xbb",
      }),
    ).toEqual({
      scheme: "Single Key",
      innerType: "Secp256k1 ECDSA",
      rawType: "secp256k1_ecdsa_signature",
      subKeys: [{type: "secp256k1_ecdsa", display: "Secp256k1 ECDSA"}],
      totalKeys: 1,
    });
  });
});

describe("extractAuthenticatorForAccount", () => {
  it("extracts sender, fee payer, and secondary signer authenticators by address", () => {
    const feePayerAuth = {
      type: "single_key_signature",
      public_key: {type: "secp256k1_ecdsa", value: "0x04aa"},
      signature: {type: "secp256k1_ecdsa", value: "0xbb"},
    };
    const secondaryAuth = {
      type: "single_key_signature",
      public_key: {type: "keyless", value: "0xcc"},
      signature: {type: "keyless", value: "0xdd"},
    };
    const sig = {
      type: "fee_payer_signature",
      sender: ed25519Account,
      secondary_signer_addresses: ["0x2"],
      secondary_signers: [secondaryAuth],
      fee_payer_address: "0x3",
      fee_payer_signer: feePayerAuth,
    };

    expect(extractAuthenticatorForAccount(sig, "0x1", "0x01")).toEqual(
      ed25519Account,
    );
    expect(extractAuthenticatorForAccount(sig, "0x1", "0x02")).toEqual(
      secondaryAuth,
    );
    expect(extractAuthenticatorForAccount(sig, "0x1", "0x03")).toEqual(
      feePayerAuth,
    );
    expect(extractAuthenticatorForAccount(sig, "0x1", "0x04")).toBeNull();
  });
});
