import type {Types} from "~/types/aptos";

/** Canonical AIP-137 specification for Aptos post-quantum (SLH-DSA-SHA2-128s) accounts. */
export const AIP_137_URL =
  "https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-137-post-quantum-aptos-accounts-via-slh-dsa-sha2-128s.md";

export type PostQuantumSignerRole = "sender" | "secondary_signer" | "fee_payer";

export type PostQuantumSignatureInfo = {
  /** Deduplicated human-readable scheme labels, e.g. ["SLH-DSA-SHA2-128s"]. */
  schemes: string[];
  /** Deduplicated raw type strings as received, e.g. ["slh_dsa__sha2_128s"]. */
  rawTypes: string[];
  /** Distinct signer roles that contributed at least one post-quantum signature. */
  signerRoles: PostQuantumSignerRole[];
  /** True when every participating signer/signature in the transaction is post-quantum. */
  allSignersPostQuantum: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Normalize a key/signature type string for matching.
 *
 * Notably, aptos-core's REST API uses `#[serde(rename_all = "snake_case")]`,
 * serializing `SlhDsa_Sha2_128s` as `"slh_dsa__sha2_128s"` (double underscore)
 * and `MlDsa44` as `"ml_dsa44"` (no underscore before `44`), while
 * `@aptos-labs/ts-sdk` and the indexer may emit `"slh_dsa_sha2_128s"` or
 * `"ml_dsa_44"`. Collapsing repeated underscores handles hyphen/underscore
 * forms uniformly; callers matching ML-DSA / FN-DSA also accept digits directly
 * following the prefix.
 */
function normalizeSchemeType(rawType: string): string {
  return rawType
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
}

/**
 * True when an Aptos public-key or signature `type` string identifies a
 * post-quantum cryptographic scheme (SLH-DSA-SHA2-128s per AIP-137, ML-DSA-44
 * per FIPS 204, plus forward-compatible NIST PQC families such as ML-DSA-65/87
 * and FN-DSA).
 */
export function isPostQuantumKeyOrSignatureType(rawType: string): boolean {
  if (!rawType) return false;
  const normalized = normalizeSchemeType(rawType);
  return (
    normalized === "slh_dsa" ||
    normalized.startsWith("slh_dsa_") ||
    normalized === "ml_dsa" ||
    /^ml_dsa(?:_|\d)/.test(normalized) ||
    normalized === "fn_dsa" ||
    /^fn_dsa(?:_|\d)/.test(normalized) ||
    normalized.startsWith("sphincs") ||
    normalized.startsWith("dilithium") ||
    normalized.startsWith("falcon")
  );
}

/**
 * Format a post-quantum key/signature `type` string for display
 * (e.g. `"slh_dsa__sha2_128s"` -> `"SLH-DSA-SHA2-128s"`,
 * `"ml_dsa44"` / `"ml_dsa_44"` -> `"ML-DSA-44"`).
 */
export function humanizePostQuantumScheme(rawType: string): string {
  const normalized = normalizeSchemeType(rawType);

  if (normalized === "slh_dsa_sha2_128s") {
    return "SLH-DSA-SHA2-128s";
  }

  if (normalized === "slh_dsa") {
    return "SLH-DSA";
  }

  if (normalized.startsWith("slh_dsa_")) {
    const rest = normalized
      .slice("slh_dsa_".length)
      .split("_")
      .filter(Boolean)
      .map((part) => {
        // FIPS 205 parameter sets end with lowercase 's' (small) or 'f' (fast)
        if (/^\d+[sf]$/.test(part)) {
          return part;
        }
        return part.toUpperCase();
      });
    return rest.length > 0 ? `SLH-DSA-${rest.join("-")}` : "SLH-DSA";
  }

  if (normalized === "ml_dsa") {
    return "ML-DSA";
  }

  if (/^ml_dsa(?:_|\d)/.test(normalized)) {
    const rest = normalized
      .slice("ml_dsa".length)
      .replace(/^_+/, "")
      .split("_")
      .filter(Boolean)
      .map((part) => part.toUpperCase());
    return rest.length > 0 ? `ML-DSA-${rest.join("-")}` : "ML-DSA";
  }

  if (normalized === "fn_dsa") {
    return "FN-DSA";
  }

  if (/^fn_dsa(?:_|\d)/.test(normalized)) {
    const rest = normalized
      .slice("fn_dsa".length)
      .replace(/^_+/, "")
      .split("_")
      .filter(Boolean)
      .map((part) => part.toUpperCase());
    return rest.length > 0 ? `FN-DSA-${rest.join("-")}` : "FN-DSA";
  }

  return normalized
    .split("_")
    .filter(Boolean)
    .map((part) => part.toUpperCase())
    .join("-");
}

type AuthenticatorInspection = {
  pqRawTypes: string[];
  allSignaturesPostQuantum: boolean;
  isNoSignature: boolean;
};

function inspectAccountAuthenticator(auth: unknown): AuthenticatorInspection {
  if (!isRecord(auth)) {
    return {
      pqRawTypes: [],
      allSignaturesPostQuantum: false,
      isNoSignature: true,
    };
  }

  const rawType = typeof auth.type === "string" ? auth.type : "";
  if (rawType === "no_account_signature") {
    return {
      pqRawTypes: [],
      allSignaturesPostQuantum: true,
      isNoSignature: true,
    };
  }

  // MultiKey authenticator (`single_sender` with `public_keys`/`signatures`, or `multi_key_signature`)
  if (Array.isArray(auth.signatures)) {
    const pqRawTypes: string[] = [];
    let countedSignatures = 0;
    let pqCount = 0;

    for (const entry of auth.signatures) {
      if (!isRecord(entry)) {
        // Legacy multi_ed25519_signature stores hex strings in `signatures`
        if (typeof entry === "string") {
          countedSignatures += 1;
        }
        continue;
      }
      const innerSig = isRecord(entry.signature) ? entry.signature : entry;
      const innerType = typeof innerSig.type === "string" ? innerSig.type : "";
      if (innerType) {
        countedSignatures += 1;
        if (isPostQuantumKeyOrSignatureType(innerType)) {
          pqRawTypes.push(innerType);
          pqCount += 1;
        }
      }
    }

    return {
      pqRawTypes,
      allSignaturesPostQuantum:
        countedSignatures > 0 && pqCount === countedSignatures,
      isNoSignature: false,
    };
  }

  // SingleKey authenticator (`single_sender` or `single_key_signature`)
  if (isRecord(auth.signature) || isRecord(auth.public_key)) {
    const sigType =
      isRecord(auth.signature) && typeof auth.signature.type === "string"
        ? auth.signature.type
        : "";
    const pkType =
      isRecord(auth.public_key) && typeof auth.public_key.type === "string"
        ? auth.public_key.type
        : "";
    const candidate = sigType || pkType;
    if (candidate && isPostQuantumKeyOrSignatureType(candidate)) {
      return {
        pqRawTypes: [candidate],
        allSignaturesPostQuantum: true,
        isNoSignature: false,
      };
    }
    return {
      pqRawTypes: [],
      allSignaturesPostQuantum: false,
      isNoSignature: false,
    };
  }

  // Indexer-reconstructed or flat signature shapes (`any_signature_type` / `public_key_type` / direct `type`)
  const flatCandidates = [
    auth.any_signature_type,
    auth.public_key_type,
    auth.type,
  ].filter((v): v is string => typeof v === "string" && v.length > 0);

  for (const candidate of flatCandidates) {
    if (isPostQuantumKeyOrSignatureType(candidate)) {
      return {
        pqRawTypes: [candidate],
        allSignaturesPostQuantum: true,
        isNoSignature: false,
      };
    }
  }

  return {
    pqRawTypes: [],
    allSignaturesPostQuantum: false,
    isNoSignature: false,
  };
}

/**
 * Inspect an Aptos transaction `signature` object (REST, TS SDK, or indexer
 * fallback shape) and return structured post-quantum metadata when at least
 * one participating signature uses a post-quantum scheme.
 */
export function extractPostQuantumSignatureInfo(
  signature: unknown,
): PostQuantumSignatureInfo | null {
  if (!isRecord(signature)) {
    return null;
  }

  const rawTypes: string[] = [];
  const rawTypeSet = new Set<string>();
  const schemes: string[] = [];
  const schemeSet = new Set<string>();
  const signerRoles: PostQuantumSignerRole[] = [];
  const roleSet = new Set<PostQuantumSignerRole>();

  let participatingSigners = 0;
  let allSignersPostQuantum = true;

  const recordInspection = (
    role: PostQuantumSignerRole,
    inspection: AuthenticatorInspection,
  ) => {
    if (inspection.isNoSignature) {
      return;
    }
    participatingSigners += 1;
    if (!inspection.allSignaturesPostQuantum) {
      allSignersPostQuantum = false;
    }
    if (inspection.pqRawTypes.length > 0) {
      if (!roleSet.has(role)) {
        roleSet.add(role);
        signerRoles.push(role);
      }
      for (const raw of inspection.pqRawTypes) {
        if (!rawTypeSet.has(raw)) {
          rawTypeSet.add(raw);
          rawTypes.push(raw);
        }
        const humanized = humanizePostQuantumScheme(raw);
        if (!schemeSet.has(humanized)) {
          schemeSet.add(humanized);
          schemes.push(humanized);
        }
      }
    }
  };

  const topType = typeof signature.type === "string" ? signature.type : "";
  if (
    topType === "multi_agent_signature" ||
    topType === "fee_payer_signature"
  ) {
    recordInspection("sender", inspectAccountAuthenticator(signature.sender));
    if (Array.isArray(signature.secondary_signers)) {
      for (const secondary of signature.secondary_signers) {
        recordInspection(
          "secondary_signer",
          inspectAccountAuthenticator(secondary),
        );
      }
    }
    if (topType === "fee_payer_signature" && "fee_payer_signer" in signature) {
      recordInspection(
        "fee_payer",
        inspectAccountAuthenticator(signature.fee_payer_signer),
      );
    }
  } else {
    recordInspection("sender", inspectAccountAuthenticator(signature));
  }

  if (rawTypes.length === 0) {
    return null;
  }

  return {
    schemes,
    rawTypes,
    signerRoles,
    allSignersPostQuantum: participatingSigners > 0 && allSignersPostQuantum,
  };
}

/**
 * Return post-quantum signature details for a transaction, or `null` when the
 * transaction does not carry a post-quantum signature.
 */
export function getTransactionPostQuantumInfo(
  transaction: Types.Transaction | null | undefined,
): PostQuantumSignatureInfo | null {
  if (!transaction || !("signature" in transaction)) {
    return null;
  }
  return extractPostQuantumSignatureInfo(transaction.signature);
}

/** True when a transaction carries at least one post-quantum signature. */
export function hasPostQuantumSignature(
  transaction: Types.Transaction | null | undefined,
): boolean {
  return getTransactionPostQuantumInfo(transaction) !== null;
}
