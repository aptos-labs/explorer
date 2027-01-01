import {Serializer, SigningScheme} from "@aptos-labs/ts-sdk";
import {sha3_256} from "@noble/hashes/sha3.js";
import {tryStandardizeAddress} from "../../../utils";
import {
  humanizeInnerKeyType,
  unwrapSenderAuthenticator,
} from "./accountKeyType";

/**
 * Account public-key extraction and authentication-key verification.
 *
 * Aptos accounts store only a 32-byte `authentication_key` hash on-chain —
 * never the raw public key. The raw public key only becomes visible on-chain
 * once the account signs a transaction.
 *
 * This module extracts the sender's public key(s) from a transaction signature
 * and derives the corresponding Aptos `AuthenticationKey` according to
 * `aptos-core`'s BCS + SHA3-256 scheme rules:
 *   - Legacy Ed25519 (`Scheme::Ed25519 = 0`):
 *       `SHA3-256(pk_32_bytes || 0x00)`
 *   - Legacy Multi-Ed25519 (`Scheme::MultiEd25519 = 1`):
 *       `SHA3-256(pk_0 || ... || pk_{n-1} || u8(threshold) || 0x01)`
 *   - Unified SingleKey (`Scheme::SingleKey = 2`):
 *       `SHA3-256(bcs(AnyPublicKey) || 0x02)`
 *   - Unified MultiKey (`Scheme::MultiKey = 3`):
 *       `SHA3-256(bcs(MultiKey { public_keys, signatures_required }) || 0x03)`
 *
 * Callers must compare `derivedAuthenticationKey` against the account's current
 * on-chain `authentication_key` (via `verifyAccountPublicKey`) before showing
 * the key — if the account rotated its authentication key after its last
 * transaction, the derived hash will not match and the current public key is
 * not yet recorded on-chain.
 */

export type AccountPublicKeyScheme =
  | "Ed25519"
  | "Multi-Ed25519"
  | "Single Key"
  | "MultiKey";

export type AccountPublicKeyEntry = {
  /** Raw inner public-key type string (e.g. `ed25519`, `secp256k1_ecdsa`, `slh_dsa__sha2_128s`). */
  type: string;
  /** Human-readable public-key type label (e.g. `Ed25519`, `SLH-DSA-SHA2-128s`). */
  displayType: string;
  /** Canonical lowercase `0x`-prefixed hex encoding of the public key bytes. */
  value: string;
};

export type AccountPublicKeyInfo = {
  scheme: AccountPublicKeyScheme;
  keys: AccountPublicKeyEntry[];
  /** Signature threshold for `Multi-Ed25519` and `MultiKey` accounts. */
  threshold?: number;
  /** Derived 32-byte authentication key (`0x` + 64 lowercase hex characters). */
  derivedAuthenticationKey: string;
};

const ED25519_PUBLIC_KEY_LENGTH = 32;
const SLH_DSA_SHA2_128S_PUBLIC_KEY_LENGTH = 32;
const ML_DSA_44_PUBLIC_KEY_LENGTH = 1312;

const ANY_PUBLIC_KEY_VARIANT = {
  ED25519: 0,
  SECP256K1: 1,
  SECP256R1: 2,
  KEYLESS: 3,
  FEDERATED_KEYLESS: 4,
  SLH_DSA_SHA2_128S: 5,
  ML_DSA_44: 6,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHexBytes(raw: unknown): Uint8Array | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  const hex =
    trimmed.startsWith("0x") || trimmed.startsWith("0X")
      ? trimmed.slice(2)
      : trimmed;
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "0x";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function parseThresholdU8(value: unknown, maxKeys: number): number | null {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number.parseInt(value.trim(), 10)
        : Number.NaN;
  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    parsed > 255 ||
    parsed > maxKeys
  ) {
    return null;
  }
  return parsed;
}

function deriveAuthenticationKey(preimage: Uint8Array, scheme: number): string {
  const input = new Uint8Array(preimage.length + 1);
  input.set(preimage, 0);
  input[preimage.length] = scheme;
  return bytesToHex(sha3_256(input));
}

function normalizeInnerKeyType(rawType: string): string {
  return rawType
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
}

/**
 * BCS-serialize one `AnyPublicKey` variant from its REST API `{ type, value }`
 * fields.
 *
 * In `aptos-core`, `Ed25519`, `Secp256k1Ecdsa`, `Secp256r1Ecdsa`,
 * `SlhDsa_Sha2_128s`, and `MlDsa44` derive `SerializeKey` (length-prefixed byte
 * vector in BCS), whereas `KeylessPublicKey::to_bytes()` and
 * `FederatedKeylessPublicKey::to_bytes()` already return the inner struct's BCS
 * bytes (serialized inline with no extra byte-vector length prefix).
 */
function serializeAnyPublicKey(
  serializer: Serializer,
  rawType: string,
  valueBytes: Uint8Array,
): boolean {
  const normalized = normalizeInnerKeyType(rawType);
  switch (normalized) {
    case "ed25519":
      if (valueBytes.length !== ED25519_PUBLIC_KEY_LENGTH) {
        return false;
      }
      serializer.serializeU32AsUleb128(ANY_PUBLIC_KEY_VARIANT.ED25519);
      serializer.serializeBytes(valueBytes);
      return true;
    case "secp256k1_ecdsa":
      serializer.serializeU32AsUleb128(ANY_PUBLIC_KEY_VARIANT.SECP256K1);
      serializer.serializeBytes(valueBytes);
      return true;
    case "secp256r1_ecdsa":
      serializer.serializeU32AsUleb128(ANY_PUBLIC_KEY_VARIANT.SECP256R1);
      serializer.serializeBytes(valueBytes);
      return true;
    case "keyless":
      serializer.serializeU32AsUleb128(ANY_PUBLIC_KEY_VARIANT.KEYLESS);
      serializer.serializeFixedBytes(valueBytes);
      return true;
    case "federated_keyless":
      serializer.serializeU32AsUleb128(
        ANY_PUBLIC_KEY_VARIANT.FEDERATED_KEYLESS,
      );
      serializer.serializeFixedBytes(valueBytes);
      return true;
    case "slh_dsa_sha2_128s":
      if (valueBytes.length !== SLH_DSA_SHA2_128S_PUBLIC_KEY_LENGTH) {
        return false;
      }
      serializer.serializeU32AsUleb128(
        ANY_PUBLIC_KEY_VARIANT.SLH_DSA_SHA2_128S,
      );
      serializer.serializeBytes(valueBytes);
      return true;
    case "ml_dsa44":
    case "ml_dsa_44":
      if (valueBytes.length !== ML_DSA_44_PUBLIC_KEY_LENGTH) {
        return false;
      }
      serializer.serializeU32AsUleb128(ANY_PUBLIC_KEY_VARIANT.ML_DSA_44);
      serializer.serializeBytes(valueBytes);
      return true;
    default:
      return false;
  }
}

function extractLegacyEd25519(
  rawPublicKey: unknown,
): AccountPublicKeyInfo | null {
  const bytes = parseHexBytes(rawPublicKey);
  if (!bytes || bytes.length !== ED25519_PUBLIC_KEY_LENGTH) {
    return null;
  }
  return {
    scheme: "Ed25519",
    keys: [
      {
        type: "ed25519",
        displayType: "Ed25519",
        value: bytesToHex(bytes),
      },
    ],
    derivedAuthenticationKey: deriveAuthenticationKey(
      bytes,
      SigningScheme.Ed25519,
    ),
  };
}

function extractLegacyMultiEd25519(
  rawPublicKeys: unknown[],
  rawThreshold: unknown,
): AccountPublicKeyInfo | null {
  if (rawPublicKeys.length === 0) {
    return null;
  }
  const parsedKeys: Uint8Array[] = [];
  for (const item of rawPublicKeys) {
    const bytes = parseHexBytes(item);
    if (!bytes || bytes.length !== ED25519_PUBLIC_KEY_LENGTH) {
      return null;
    }
    parsedKeys.push(bytes);
  }
  const threshold = parseThresholdU8(rawThreshold, parsedKeys.length);
  if (threshold === null) {
    return null;
  }

  const preimage = new Uint8Array(
    parsedKeys.length * ED25519_PUBLIC_KEY_LENGTH + 1,
  );
  parsedKeys.forEach((pkBytes, idx) => {
    preimage.set(pkBytes, idx * ED25519_PUBLIC_KEY_LENGTH);
  });
  preimage[parsedKeys.length * ED25519_PUBLIC_KEY_LENGTH] = threshold;

  return {
    scheme: "Multi-Ed25519",
    keys: parsedKeys.map((pkBytes) => ({
      type: "ed25519",
      displayType: "Ed25519",
      value: bytesToHex(pkBytes),
    })),
    threshold,
    derivedAuthenticationKey: deriveAuthenticationKey(
      preimage,
      SigningScheme.MultiEd25519,
    ),
  };
}

function extractSingleKey(rawPublicKey: unknown): AccountPublicKeyInfo | null {
  if (!isRecord(rawPublicKey) || typeof rawPublicKey.type !== "string") {
    return null;
  }
  const valueBytes = parseHexBytes(rawPublicKey.value);
  if (!valueBytes) {
    return null;
  }
  const serializer = new Serializer();
  if (!serializeAnyPublicKey(serializer, rawPublicKey.type, valueBytes)) {
    return null;
  }
  return {
    scheme: "Single Key",
    keys: [
      {
        type: rawPublicKey.type,
        displayType: humanizeInnerKeyType(rawPublicKey.type),
        value: bytesToHex(valueBytes),
      },
    ],
    derivedAuthenticationKey: deriveAuthenticationKey(
      serializer.toUint8Array(),
      SigningScheme.SingleKey,
    ),
  };
}

function extractMultiKey(
  rawPublicKeys: unknown[],
  rawSignaturesRequired: unknown,
): AccountPublicKeyInfo | null {
  if (rawPublicKeys.length === 0) {
    return null;
  }
  const threshold = parseThresholdU8(
    rawSignaturesRequired,
    rawPublicKeys.length,
  );
  if (threshold === null) {
    return null;
  }

  const serializer = new Serializer();
  serializer.serializeU32AsUleb128(rawPublicKeys.length);

  const keys: AccountPublicKeyEntry[] = [];
  for (const item of rawPublicKeys) {
    if (!isRecord(item) || typeof item.type !== "string") {
      return null;
    }
    const valueBytes = parseHexBytes(item.value);
    if (!valueBytes) {
      return null;
    }
    if (!serializeAnyPublicKey(serializer, item.type, valueBytes)) {
      return null;
    }
    keys.push({
      type: item.type,
      displayType: humanizeInnerKeyType(item.type),
      value: bytesToHex(valueBytes),
    });
  }

  serializer.serializeU8(threshold);

  return {
    scheme: "MultiKey",
    keys,
    threshold,
    derivedAuthenticationKey: deriveAuthenticationKey(
      serializer.toUint8Array(),
      SigningScheme.MultiKey,
    ),
  };
}

/**
 * Extract the sender's public key(s) and derived authentication key from a
 * transaction's `signature` field. Returns `null` when the signature is
 * missing, malformed, or uses a scheme whose authentication key cannot be
 * derived from a public key (e.g. account abstraction).
 */
export function extractAccountPublicKeyFromSignature(
  signature: unknown,
): AccountPublicKeyInfo | null {
  const sender = unwrapSenderAuthenticator(signature);
  if (!isRecord(sender)) {
    return null;
  }

  const rawType = typeof sender.type === "string" ? sender.type : "";

  if (rawType === "ed25519_signature") {
    return extractLegacyEd25519(sender.public_key);
  }

  if (rawType === "multi_ed25519_signature") {
    if (!Array.isArray(sender.public_keys)) {
      return null;
    }
    return extractLegacyMultiEd25519(sender.public_keys, sender.threshold);
  }

  if (rawType === "single_key_signature") {
    if (
      typeof sender.public_key === "string" &&
      typeof sender.public_key_type === "string"
    ) {
      return extractSingleKey({
        type: sender.public_key_type,
        value: sender.public_key,
      });
    }
    return extractSingleKey(sender.public_key);
  }

  if (rawType === "multi_key_signature") {
    if (!Array.isArray(sender.public_keys)) {
      return null;
    }
    return extractMultiKey(sender.public_keys, sender.signatures_required);
  }

  if (rawType === "single_sender") {
    if (Array.isArray(sender.public_keys)) {
      if (
        sender.public_keys.length > 0 &&
        typeof sender.public_keys[0] === "string"
      ) {
        return extractLegacyMultiEd25519(sender.public_keys, sender.threshold);
      }
      return extractMultiKey(sender.public_keys, sender.signatures_required);
    }
    if (
      typeof sender.public_key === "string" &&
      typeof sender.public_key_type === "string"
    ) {
      return extractSingleKey({
        type: sender.public_key_type,
        value: sender.public_key,
      });
    }
    if (typeof sender.public_key === "string") {
      return extractLegacyEd25519(sender.public_key);
    }
    return extractSingleKey(sender.public_key);
  }

  return null;
}

/**
 * Return `publicKey` only when its derived authentication key matches the
 * account's current on-chain `authenticationKey`. Otherwise returns `null`.
 */
export function verifyAccountPublicKey(
  publicKey: AccountPublicKeyInfo | null | undefined,
  authenticationKey: string | null | undefined,
): AccountPublicKeyInfo | null {
  if (!publicKey || !authenticationKey) {
    return null;
  }
  const derived = tryStandardizeAddress(publicKey.derivedAuthenticationKey);
  const onChain = tryStandardizeAddress(authenticationKey);
  if (!derived || !onChain || derived !== onChain) {
    return null;
  }
  return publicKey;
}

/**
 * Convenience helper that extracts the sender's public key from `signature`
 * and verifies that it matches `authenticationKey`.
 */
export function extractVerifiedAccountPublicKey(
  signature: unknown,
  authenticationKey: string | null | undefined,
): AccountPublicKeyInfo | null {
  return verifyAccountPublicKey(
    extractAccountPublicKeyFromSignature(signature),
    authenticationKey,
  );
}
