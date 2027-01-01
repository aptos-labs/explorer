import {tryStandardizeAddress} from "../../../utils";
import {
  humanizePostQuantumScheme,
  isPostQuantumKeyOrSignatureType,
} from "../../../utils/postQuantumSignature";

/**
 * Account key-type extraction.
 *
 * Given a transaction submitted by an account (or just its `signature` field),
 * derive a human-readable description of the authentication scheme the
 * account most recently used to sign. For MultiKey schemes, also list the
 * sub-key types so users can see exactly which key types make up the
 * threshold key.
 *
 * Aptos REST `signature` shapes (sender authenticator):
 *   - `ed25519_signature`           — legacy single Ed25519 key.
 *   - `multi_ed25519_signature`     — legacy K-of-N Ed25519 multi-sig.
 *   - `single_key_signature`        — unified SingleKey (REST nested or indexer flat).
 *   - `multi_key_signature`         — unified MultiKey (REST nested or indexer flat).
 *   - `abstract_signature`          — Account Abstraction / Derivable Account Abstraction (DAA).
 *   - `no_account_signature`        — NoAccountAuthenticator placeholder.
 *   - `single_sender`               — flattened (or wrapped) AccountSignature, covering all
 *                                     of the above variants.
 *
 * Multi-agent and fee-payer authenticators wrap a sender authenticator under
 * `signature.sender`; this module unwraps those before classifying.
 */

export type SubKeyType = {
  type: string;
  display: string;
};

export type AccountKeyTypeInfo = {
  /** Human-readable scheme label, e.g. "Single Key", "MultiKey", "Ed25519". */
  scheme: string;
  /** Optional sub-label describing the inner key type or authenticator detail. */
  innerType?: string;
  /** Sub-keys for MultiKey / Multi-Ed25519 / Single Key schemes. */
  subKeys?: SubKeyType[];
  /** Number of signatures required (MultiKey / Multi-Ed25519). */
  signaturesRequired?: number;
  /** Total number of public keys (MultiKey / Multi-Ed25519 / Single Key). */
  totalKeys?: number;
  /** Raw underlying signature `type` field (e.g. `single_sender`). */
  rawType: string;
};

function normalizeInnerType(type: string): string {
  return type
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
}

function isWebAuthnType(type: string): boolean {
  const normalized = normalizeInnerType(type);
  return normalized === "web_authn" || normalized === "webauthn";
}

function formatSingleKeyInnerType(pkType: string, sigType: string): string {
  const normalizedPk = normalizeInnerType(pkType);
  if (
    (normalizedPk === "secp256r1_ecdsa" || normalizedPk === "secp256r1") &&
    isWebAuthnType(sigType)
  ) {
    return "Passkey / Secp256r1 ECDSA";
  }
  return humanizeInnerKeyType(pkType);
}

/**
 * Map an inner public-key `type` string from the Aptos REST API into a
 * human-friendly label. Unknown values are returned as-is so we never hide
 * forward-compatible fields the API may add.
 */
export function humanizeInnerKeyType(type: string): string {
  const normalized = normalizeInnerType(type);
  switch (normalized) {
    case "ed25519":
      return "Ed25519";
    case "secp256k1_ecdsa":
    case "secp256k1":
      return "Secp256k1 ECDSA";
    case "secp256r1_ecdsa":
    case "secp256r1":
      return "Secp256r1 ECDSA";
    case "web_authn":
    case "webauthn":
      return "Passkey / WebAuthn";
    case "keyless":
      return "Keyless";
    case "federated_keyless":
      return "Federated Keyless";
    default:
      if (isPostQuantumKeyOrSignatureType(type)) {
        return humanizePostQuantumScheme(type);
      }
      return type.replaceAll("_", " ");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePositiveInt(value: unknown): number | undefined {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number.parseInt(value.trim(), 10)
        : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseAbstractFunctionInfo(functionInfo: string): {
  scheme: string;
  innerType?: string;
} {
  const trimmed = functionInfo.trim();
  if (!trimmed) {
    return {scheme: "Account Abstraction"};
  }

  const parts = trimmed.split("::");
  const moduleName = (parts[1] ?? "").toLowerCase();

  if (moduleName === "solana_derivable_account") {
    return {
      scheme: "Derivable Account Abstraction",
      innerType: "Solana",
    };
  }
  if (moduleName === "ethereum_derivable_account") {
    return {
      scheme: "Derivable Account Abstraction",
      innerType: "Ethereum",
    };
  }
  if (moduleName === "sui_derivable_account") {
    return {
      scheme: "Derivable Account Abstraction",
      innerType: "Sui",
    };
  }
  if (moduleName.endsWith("_derivable_account")) {
    const prefix = moduleName.slice(0, -"_derivable_account".length);
    const label = prefix
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return {
      scheme: "Derivable Account Abstraction",
      innerType: label || trimmed,
    };
  }

  if (parts.length >= 3) {
    const rawAddr = parts[0];
    const cleanAddr = /^(?:0x)?0*[0-9a-fA-F]+$/.test(rawAddr)
      ? `0x${rawAddr.replace(/^0x/i, "").replace(/^0+/, "") || "0"}`
      : rawAddr;
    const shortAddr =
      cleanAddr.length > 14
        ? `${cleanAddr.slice(0, 6)}...${cleanAddr.slice(-4)}`
        : cleanAddr;
    return {
      scheme: "Account Abstraction",
      innerType: `${shortAddr}::${parts.slice(1).join("::")}`,
    };
  }

  return {
    scheme: "Account Abstraction",
    innerType: trimmed,
  };
}

/**
 * Unwrap multi-agent / fee-payer / wrapped single-sender wrappers to the
 * primary signer authenticator. For other shapes, returns the input untouched.
 */
export function unwrapSenderAuthenticator(signature: unknown): unknown {
  let current: unknown = signature;
  for (let depth = 0; depth < 4; depth += 1) {
    if (!isRecord(current)) {
      return current;
    }
    const t = current.type;
    if (
      (t === "multi_agent_signature" || t === "fee_payer_signature") &&
      "sender" in current
    ) {
      current = current.sender;
      continue;
    }
    if (t === "single_sender" && isRecord(current.sender)) {
      current = current.sender;
      continue;
    }
    return current;
  }
  return current;
}

/**
 * Extract the account authenticator belonging to `targetAddress` from a
 * transaction's `signature` object (handling sender, fee payer, and secondary
 * signer positions). Returns `null` when `targetAddress` did not sign.
 */
export function extractAuthenticatorForAccount(
  signature: unknown,
  senderAddress: string | undefined,
  targetAddress: string,
): unknown {
  const normalizedTarget = tryStandardizeAddress(targetAddress);
  const normalizedSender = senderAddress
    ? tryStandardizeAddress(senderAddress)
    : undefined;

  if (!normalizedSender || normalizedSender === normalizedTarget) {
    return unwrapSenderAuthenticator(signature);
  }

  if (!isRecord(signature) || !normalizedTarget) {
    return null;
  }

  if (
    signature.type === "fee_payer_signature" &&
    typeof signature.fee_payer_address === "string" &&
    tryStandardizeAddress(signature.fee_payer_address) === normalizedTarget
  ) {
    return unwrapSenderAuthenticator(signature.fee_payer_signer);
  }

  if (
    (signature.type === "multi_agent_signature" ||
      signature.type === "fee_payer_signature") &&
    Array.isArray(signature.secondary_signer_addresses) &&
    Array.isArray(signature.secondary_signers)
  ) {
    for (let i = 0; i < signature.secondary_signer_addresses.length; i += 1) {
      const candidate = signature.secondary_signer_addresses[i];
      if (
        typeof candidate === "string" &&
        tryStandardizeAddress(candidate) === normalizedTarget
      ) {
        return unwrapSenderAuthenticator(signature.secondary_signers[i]);
      }
    }
  }

  return null;
}

function classifyMultiEd25519(
  sender: Record<string, unknown>,
  rawType: string,
): AccountKeyTypeInfo {
  const publicKeys = Array.isArray(sender.public_keys)
    ? sender.public_keys.filter((k): k is string => typeof k === "string")
    : [];
  const threshold = parsePositiveInt(sender.threshold);
  return {
    scheme: "Multi-Ed25519",
    rawType,
    subKeys: publicKeys.map(() => ({type: "ed25519", display: "Ed25519"})),
    signaturesRequired: threshold,
    totalKeys: publicKeys.length || undefined,
  };
}

/**
 * Extract a structured key-type description from a transaction's `signature`
 * (or any sender authenticator). Returns `null` when the signature is missing
 * or completely unrecognized.
 */
export function extractAccountKeyTypeFromSignature(
  signature: unknown,
): AccountKeyTypeInfo | null {
  const sender = unwrapSenderAuthenticator(signature);
  if (!isRecord(sender)) {
    return null;
  }

  const rawType = typeof sender.type === "string" ? sender.type : "";

  if (rawType === "ed25519_signature") {
    return {
      scheme: "Ed25519",
      rawType,
    };
  }

  if (rawType === "secp256k1_ecdsa_signature") {
    return {
      scheme: "Single Key",
      rawType,
      innerType: "Secp256k1 ECDSA",
      subKeys: [{type: "secp256k1_ecdsa", display: "Secp256k1 ECDSA"}],
      totalKeys: 1,
    };
  }

  if (rawType === "multi_ed25519_signature") {
    return classifyMultiEd25519(sender, rawType);
  }

  if (rawType === "abstract_signature") {
    const parsed =
      typeof sender.function_info === "string"
        ? parseAbstractFunctionInfo(sender.function_info)
        : {scheme: "Account Abstraction"};
    return {
      ...parsed,
      rawType,
    };
  }

  if (rawType === "no_account_signature") {
    return {
      scheme: "No Account Signature",
      rawType,
    };
  }

  if (
    rawType === "single_sender" ||
    rawType === "single_key_signature" ||
    rawType === "multi_key_signature"
  ) {
    if (
      rawType === "single_sender" &&
      (typeof sender.function_info === "string" || "auth_data" in sender)
    ) {
      const parsed =
        typeof sender.function_info === "string"
          ? parseAbstractFunctionInfo(sender.function_info)
          : {scheme: "Account Abstraction"};
      return {
        ...parsed,
        rawType,
      };
    }

    if (Array.isArray(sender.public_keys)) {
      if (
        rawType === "single_sender" &&
        sender.public_keys.length > 0 &&
        typeof sender.public_keys[0] === "string"
      ) {
        return classifyMultiEd25519(sender, rawType);
      }

      const subKeys: SubKeyType[] = [];
      for (const pk of sender.public_keys) {
        if (isRecord(pk) && typeof pk.type === "string") {
          subKeys.push({
            type: pk.type,
            display: humanizeInnerKeyType(pk.type),
          });
        }
      }
      const signaturesRequired = parsePositiveInt(
        sender.signatures_required ?? sender.threshold,
      );
      return {
        scheme: "MultiKey",
        rawType,
        subKeys,
        signaturesRequired,
        totalKeys: subKeys.length || undefined,
      };
    }

    if (rawType === "multi_key_signature") {
      const signaturesRequired = parsePositiveInt(
        sender.signatures_required ?? sender.threshold,
      );
      const innerRaw =
        typeof sender.public_key_type === "string" && sender.public_key_type
          ? sender.public_key_type
          : typeof sender.any_signature_type === "string" &&
              sender.any_signature_type
            ? sender.any_signature_type
            : "";
      return {
        scheme: "MultiKey",
        rawType,
        ...(innerRaw
          ? {
              subKeys: [
                {type: innerRaw, display: humanizeInnerKeyType(innerRaw)},
              ],
            }
          : {}),
        signaturesRequired,
      };
    }

    if (
      isRecord(sender.public_key) &&
      typeof sender.public_key.type === "string"
    ) {
      const innerRaw = sender.public_key.type;
      const sigType =
        isRecord(sender.signature) && typeof sender.signature.type === "string"
          ? sender.signature.type
          : typeof sender.any_signature_type === "string"
            ? sender.any_signature_type
            : "";
      return {
        scheme: "Single Key",
        rawType,
        innerType: formatSingleKeyInnerType(innerRaw, sigType),
        subKeys: [{type: innerRaw, display: humanizeInnerKeyType(innerRaw)}],
        totalKeys: 1,
      };
    }

    const flatPkType =
      typeof sender.public_key_type === "string" && sender.public_key_type
        ? sender.public_key_type
        : "";
    const flatSigType =
      typeof sender.any_signature_type === "string" && sender.any_signature_type
        ? sender.any_signature_type
        : "";
    if (flatPkType || flatSigType) {
      const innerRaw = flatPkType || flatSigType;
      return {
        scheme: "Single Key",
        rawType,
        innerType: formatSingleKeyInnerType(innerRaw, flatSigType),
        subKeys: [{type: innerRaw, display: humanizeInnerKeyType(innerRaw)}],
        totalKeys: 1,
      };
    }

    if (rawType === "single_sender" && typeof sender.public_key === "string") {
      return {
        scheme: "Ed25519",
        rawType,
      };
    }

    if (
      rawType === "single_sender" &&
      !("public_key" in sender) &&
      !("public_keys" in sender) &&
      !("signature" in sender) &&
      !("signatures" in sender)
    ) {
      return {
        scheme: "No Account Signature",
        rawType,
      };
    }

    return {
      scheme: "Single Key",
      rawType,
    };
  }

  return null;
}
