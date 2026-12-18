import {describe, expect, it} from "vitest";
import type {Types} from "~/types/aptos";
// Covers FEAT-TXN-017 — Post-Quantum Signature Indicator
import {
  extractPostQuantumSignatureInfo,
  getTransactionPostQuantumInfo,
  hasPostQuantumSignature,
  humanizePostQuantumScheme,
  isPostQuantumKeyOrSignatureType,
} from "./postQuantumSignature";

const ed25519Sig = {
  type: "ed25519_signature",
  public_key: "0x1111",
  signature: "0x2222",
};

const slhDsaRestSingleSender = {
  type: "single_sender",
  public_key: {type: "slh_dsa__sha2_128s", value: "0xaaaa"},
  signature: {type: "slh_dsa__sha2_128s", value: "0xbbbb"},
};

const slhDsaSingleKeyAccount = {
  type: "single_key_signature",
  public_key: {type: "slh_dsa__sha2_128s", value: "0xaaaa"},
  signature: {type: "slh_dsa__sha2_128s", value: "0xbbbb"},
};

const mlDsa44RestSingleSender = {
  type: "single_sender",
  public_key: {type: "ml_dsa44", value: "0xcccc"},
  signature: {type: "ml_dsa44", value: "0xdddd"},
};

describe("FEAT-TXN-017 — isPostQuantumKeyOrSignatureType", () => {
  it("matches aptos-core REST double-underscore and SDK single-underscore SLH-DSA-SHA2-128s", () => {
    expect(isPostQuantumKeyOrSignatureType("slh_dsa__sha2_128s")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("slh_dsa_sha2_128s")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("SLH-DSA-SHA2-128s")).toBe(true);
  });

  it("matches aptos-core REST ml_dsa44 (no underscore before 44) and underscore/hyphen ML-DSA variants", () => {
    expect(isPostQuantumKeyOrSignatureType("ml_dsa44")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("ml_dsa_44")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("ML-DSA-44")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("ml_dsa65")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("ml_dsa_65")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("ml_dsa87")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("ml_dsa_87")).toBe(true);
  });

  it("matches forward-compatible NIST post-quantum signature families", () => {
    expect(isPostQuantumKeyOrSignatureType("slh_dsa_sha2_128f")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("fn_dsa512")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("fn_dsa_512")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("falcon_512")).toBe(true);
    expect(isPostQuantumKeyOrSignatureType("sphincs_plus")).toBe(true);
  });

  it("rejects classical and non-PQ Aptos signature types", () => {
    for (const classical of [
      "",
      "ed25519",
      "ed25519_signature",
      "multi_ed25519_signature",
      "secp256k1_ecdsa",
      "secp256r1_ecdsa",
      "web_authn",
      "webauthn",
      "keyless",
      "federated_keyless",
      "single_sender",
      "single_key_signature",
      "multi_key_signature",
      "multi_agent_signature",
      "fee_payer_signature",
      "abstract_signature",
      "no_account_signature",
    ]) {
      expect(isPostQuantumKeyOrSignatureType(classical), classical).toBe(false);
    }
  });
});

describe("FEAT-TXN-017 — humanizePostQuantumScheme", () => {
  it("formats SLH-DSA-SHA2-128s cleanly for both underscore forms", () => {
    expect(humanizePostQuantumScheme("slh_dsa__sha2_128s")).toBe(
      "SLH-DSA-SHA2-128s",
    );
    expect(humanizePostQuantumScheme("slh_dsa_sha2_128s")).toBe(
      "SLH-DSA-SHA2-128s",
    );
  });

  it("formats ML-DSA-44 and forward-compatible ML-DSA/FN-DSA variants cleanly", () => {
    expect(humanizePostQuantumScheme("ml_dsa44")).toBe("ML-DSA-44");
    expect(humanizePostQuantumScheme("ml_dsa_44")).toBe("ML-DSA-44");
    expect(humanizePostQuantumScheme("ML-DSA-44")).toBe("ML-DSA-44");
    expect(humanizePostQuantumScheme("ml_dsa65")).toBe("ML-DSA-65");
    expect(humanizePostQuantumScheme("ml_dsa_65")).toBe("ML-DSA-65");
    expect(humanizePostQuantumScheme("ml_dsa87")).toBe("ML-DSA-87");
    expect(humanizePostQuantumScheme("ml_dsa_87")).toBe("ML-DSA-87");
    expect(humanizePostQuantumScheme("slh_dsa_sha2_128f")).toBe(
      "SLH-DSA-SHA2-128f",
    );
    expect(humanizePostQuantumScheme("slh_dsa_shake_256s")).toBe(
      "SLH-DSA-SHAKE-256s",
    );
    expect(humanizePostQuantumScheme("fn_dsa512")).toBe("FN-DSA-512");
    expect(humanizePostQuantumScheme("fn_dsa_512")).toBe("FN-DSA-512");
  });
});

describe("FEAT-TXN-017 — extractPostQuantumSignatureInfo", () => {
  it("detects REST single_sender SLH-DSA-SHA2-128s signature", () => {
    expect(extractPostQuantumSignatureInfo(slhDsaRestSingleSender)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa__sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });
  });

  it("detects REST ml_dsa44 and SDK ml_dsa_44 single_sender signatures", () => {
    expect(extractPostQuantumSignatureInfo(mlDsa44RestSingleSender)).toEqual({
      schemes: ["ML-DSA-44"],
      rawTypes: ["ml_dsa44"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });

    const sdkSig = {
      type: "single_sender",
      public_key: {type: "ml_dsa_44", value: "0xcccc"},
      signature: {type: "ml_dsa_44", value: "0xdddd"},
    };
    expect(extractPostQuantumSignatureInfo(sdkSig)).toEqual({
      schemes: ["ML-DSA-44"],
      rawTypes: ["ml_dsa_44"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });
  });

  it("detects MultiKey single_sender with Ed25519 + ML-DSA-44 signers", () => {
    const sig = {
      type: "single_sender",
      public_keys: [
        {type: "ed25519", value: "0x11"},
        {type: "ml_dsa44", value: "0x22"},
      ],
      signatures: [
        {index: 0, signature: {type: "ed25519", value: "0xaa"}},
        {index: 1, signature: {type: "ml_dsa44", value: "0xbb"}},
      ],
      signatures_required: 2,
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["ML-DSA-44"],
      rawTypes: ["ml_dsa44"],
      signerRoles: ["sender"],
      allSignersPostQuantum: false,
    });
  });

  it("detects SDK/single-underscore SLH-DSA-SHA2-128s signature", () => {
    const sig = {
      type: "single_sender",
      public_key: {type: "slh_dsa_sha2_128s", value: "0xaaaa"},
      signature: {type: "slh_dsa_sha2_128s", value: "0xbbbb"},
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa_sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });
  });

  it("detects MultiKey single_sender when a PQ signature signed", () => {
    const sig = {
      type: "single_sender",
      public_keys: [
        {type: "ed25519", value: "0x11"},
        {type: "slh_dsa__sha2_128s", value: "0x22"},
      ],
      signatures: [
        {index: 0, signature: {type: "ed25519", value: "0xaa"}},
        {index: 1, signature: {type: "slh_dsa__sha2_128s", value: "0xbb"}},
      ],
      signatures_required: 2,
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa__sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: false,
    });
  });

  it("returns null for MultiKey when a PQ public key exists but only classical keys signed", () => {
    const sig = {
      type: "single_sender",
      public_keys: [
        {type: "ed25519", value: "0x11"},
        {type: "slh_dsa__sha2_128s", value: "0x22"},
      ],
      signatures: [{index: 0, signature: {type: "ed25519", value: "0xaa"}}],
      signatures_required: 1,
    };
    expect(extractPostQuantumSignatureInfo(sig)).toBeNull();
  });

  it("marks MultiKey as allSignersPostQuantum when every signature is PQ", () => {
    const sig = {
      type: "multi_key_signature",
      public_keys: [
        {type: "slh_dsa__sha2_128s", value: "0x11"},
        {type: "slh_dsa__sha2_128s", value: "0x22"},
      ],
      signatures: [
        {index: 0, signature: {type: "slh_dsa__sha2_128s", value: "0xaa"}},
        {index: 1, signature: {type: "slh_dsa__sha2_128s", value: "0xbb"}},
      ],
      signatures_required: 2,
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa__sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });
  });

  it("detects fee_payer_signature with PQ sender and classical fee payer", () => {
    const sig = {
      type: "fee_payer_signature",
      sender: slhDsaSingleKeyAccount,
      secondary_signer_addresses: [],
      secondary_signers: [],
      fee_payer_address: "0xfee",
      fee_payer_signer: ed25519Sig,
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa__sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: false,
    });
  });

  it("detects fee_payer_signature when both sender and fee payer are PQ", () => {
    const sig = {
      type: "fee_payer_signature",
      sender: slhDsaSingleKeyAccount,
      secondary_signer_addresses: [],
      secondary_signers: [],
      fee_payer_address: "0xfee",
      fee_payer_signer: slhDsaSingleKeyAccount,
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa__sha2_128s"],
      signerRoles: ["sender", "fee_payer"],
      allSignersPostQuantum: true,
    });
  });

  it("detects multi_agent_signature when a secondary signer uses PQ", () => {
    const sig = {
      type: "multi_agent_signature",
      sender: ed25519Sig,
      secondary_signer_addresses: ["0x2"],
      secondary_signers: [slhDsaSingleKeyAccount],
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa__sha2_128s"],
      signerRoles: ["secondary_signer"],
      allSignersPostQuantum: false,
    });
  });

  it("detects indexer-reconstructed flat signature rows via any_signature_type", () => {
    const sig = {
      type: "single_key_signature",
      public_key: "0xaaaa",
      signature: "0xbbbb",
      public_key_type: "slh_dsa_sha2_128s",
      any_signature_type: "slh_dsa_sha2_128s",
    };
    expect(extractPostQuantumSignatureInfo(sig)).toEqual({
      schemes: ["SLH-DSA-SHA2-128s"],
      rawTypes: ["slh_dsa_sha2_128s"],
      signerRoles: ["sender"],
      allSignersPostQuantum: true,
    });
  });

  it("returns null for classical signatures and missing inputs", () => {
    expect(extractPostQuantumSignatureInfo(undefined)).toBeNull();
    expect(extractPostQuantumSignatureInfo(null)).toBeNull();
    expect(extractPostQuantumSignatureInfo(ed25519Sig)).toBeNull();
    expect(
      extractPostQuantumSignatureInfo({
        type: "single_sender",
        public_key: {type: "ed25519", value: "0x11"},
        signature: {type: "ed25519", value: "0x22"},
      }),
    ).toBeNull();
    expect(
      extractPostQuantumSignatureInfo({
        type: "multi_ed25519_signature",
        public_keys: ["0x11"],
        signatures: ["0x22"],
        threshold: 1,
        bitmap: "0x80",
      }),
    ).toBeNull();
  });
});

describe("FEAT-TXN-017 — transaction helpers", () => {
  it("works on user, pending, and system transactions", () => {
    const userTxn = {
      type: "user_transaction",
      version: "100",
      hash: "0x1",
      signature: slhDsaRestSingleSender,
    } as unknown as Types.Transaction;
    expect(hasPostQuantumSignature(userTxn)).toBe(true);
    expect(getTransactionPostQuantumInfo(userTxn)?.schemes).toEqual([
      "SLH-DSA-SHA2-128s",
    ]);

    const pendingTxn = {
      type: "pending_transaction",
      hash: "0x2",
      signature: slhDsaRestSingleSender,
    } as unknown as Types.Transaction;
    expect(hasPostQuantumSignature(pendingTxn)).toBe(true);

    const blockMetaTxn = {
      type: "block_metadata_transaction",
      version: "101",
      hash: "0x3",
    } as unknown as Types.Transaction;
    expect(hasPostQuantumSignature(blockMetaTxn)).toBe(false);
    expect(getTransactionPostQuantumInfo(blockMetaTxn)).toBeNull();
  });
});
