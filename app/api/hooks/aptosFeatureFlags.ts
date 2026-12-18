/**
 * Names for known Aptos on-chain feature flags. The canonical list lives in
 * the `FeatureFlag` enum at
 * `aptos-core/types/src/on_chain_config/aptos_features.rs`; this file mirrors
 * those numeric IDs (1..=133 at time of writing; 115 is unassigned in
 * aptos-core) so the explorer can render human-readable names without a
 * runtime dependency on aptos-core.
 *
 * The on-chain `0x1::features::Features` resource stores enabled flags in a
 * little-endian byte vector — bit `(id % 8)` of byte `id / 8` is set when a
 * flag is enabled. Numeric IDs are stable; we keep this registry as a static
 * snapshot.
 *
 * **Adding a new flag**: append an entry here with the ID and short label
 * matching the Rust enum (Title Case), plus `aip` if the flag is tied to an
 * Aptos Improvement Proposal (with its path registered in `AIP_PATHS_BY_NUMBER`).
 * Unknown IDs that show up on chain are surfaced as `Feature #N` so unmapped
 * flags never go silently missing — but keep this list complete so users see
 * real names.
 *
 * **Deprecated flags**: kept here with a `(deprecated)` suffix so historical
 * bitmaps still decode to readable rows. Slots whose underscore-prefixed
 * Rust name indicates "rolled out, can no longer be disabled" are tagged
 * `(rolled out)` to communicate that they are intentionally always on.
 */

export type AptosFeatureFlag = {
  id: number;
  name: string;
  aip?: number;
};

const AIP_GITHUB_BASE_URL =
  "https://github.com/aptos-foundation/AIPs/blob/main";

/**
 * Exact paths in `aptos-foundation/AIPs` (`main` branch) for every AIP
 * referenced by `APTOS_FEATURE_FLAGS`. Paths use the repo's zero-padded
 * `aips/aip-NNN-slug.md` convention so links resolve without a live GitHub
 * tree lookup.
 */
export const AIP_PATHS_BY_NUMBER: Readonly<Record<number, string>> = {
  6: "aips/aip-006-delegation-pool-for-node-operators.md",
  7: "aips/aip-007-transaction-fee-distribution.md",
  9: "aips/aip-009-resource-groups.md",
  12: "aips/aip-012-multisig-account.md",
  16: "aips/aip-016-new-cryptography-natives-for-hashing-and.md",
  20: "aips/aip-020-generic-cryptography-algebra-and-bls12-381.md",
  23: "aips/aip-023-make-ed25519-public-key-validation-native-return.md",
  25: "aips/aip-025-transaction-argument-support-for-structs.md",
  28: "aips/aip-028-partial-voting-for-on-chain-governance.md",
  30: "aips/aip-030-implement-decrease-in-staking-rewards.md",
  31: "aips/aip-031-allow-listing-for-delegation-pools.md",
  32: "aips/aip-032-storage-deletion-refund.md",
  35: "aips/aip-035-charging-invariant-violation-errors.md",
  36: "aips/aip-036-universally-unique-identifiers.md",
  39: "aips/aip-039-sponsored-transactions.md",
  43: "aips/aip-043-parallelize-digital-assets-token-v2-minting.md",
  44: "aips/aip-044-module-events.md",
  46: "aips/aip-046-new-modules-for-elgamal-pedersen-and-bulletproofs.md",
  47: "aips/aip-047-aggregators-v2.md",
  50: "aips/aip-050-change-commission-rates-in-delegation-pools.md",
  51: "aips/aip-051-changing-beneficiaries-for-operators.md",
  52: "aips/aip-052-automated-account-creation-for-sponsored.md",
  53: "aips/aip-053-make-fee-payer-address-optional-in-transaction.md",
  54: "aips/aip-054-object-code-deployment.md",
  55: "aips/aip-055-multikey-accounts.md",
  56: "aips/aip-056-resource-access-control.md",
  61: "aips/aip-061-keyless-accounts.md",
  63: "aips/aip-063-coin-to-fungible-asset-migration.md",
  65: "aips/aip-065-storage-fee-for-state-bytes-refundable.md",
  66: "aips/aip-066-passkey-accounts.md",
  67: "aips/aip-067-native-consensus-for-json-web-key-jwk.md",
  70: "aips/aip-070-parallelize-fungible-assets.md",
  71: "aips/aip-071-refactor-aptos-framework-events-with-module-events.md",
  72: "aips/aip-072-minting-standard-for-digital-assets.md",
  73: "aips/aip-073-dispatchable-token-standard.md",
  77: "aips/aip-077-multisig-v2-enhancement.md",
  79: "aips/aip-079-implementation-of-instant-on-chain-randomness.md",
  82: "aips/aip-082-transaction-context-extension.md",
  85: "aips/aip-085-improve-apt-fungibleasset-performance.md",
  86: "aips/aip-086-bn254-elliptic-curve-arithmetic-in-move.md",
  87: "aips/aip-087-introduce-native-api-to-evaluate-aggregator-value.md",
  91: "aips/aip-091-enum-types-in-the-move-vm.md",
  92: "aips/aip-092-transaction-simulation-enhancement.md",
  96: "aips/aip-096-federated-keyless-accounts.md",
  103: "aips/aip-103-permissioned-signer.md",
  104: "aips/aip-104-account-abstraction.md",
  105: "aips/aip-105-value-manipulation-move-stdlib-native-utilities.md",
  107: "aips/aip-107-new-loader-and-code-cache-for-move-vm.md",
  112: "aips/aip-112-function-values-the-move-vm.md",
  113: "aips/aip-113-derivable-account-abstraction.md",
  115: "aips/aip-115-stateless-account-update.md",
  120: "aips/aip-120-trading-engine-on-aptos.md",
  123: "aips/aip-123-orderless-transactions.md",
  126: "aips/aip-126-validator-priority-fees.md",
  127: "aips/aip-127-lazy-loading.md",
  128: "aips/aip-128-multisig-script-payloads.md",
  129: "aips/aip-129-add-extra-information-in-transaction-payload.md",
  130: "aips/aip-130-signed-integers-in-move.md",
  133: "aips/aip-133-function-value-reflection-in-move.md",
  134: "aips/aip-134-move-vm-performance-improvements.md",
  135: "aips/aip-135-monotonically-increasing-counter-native-function.md",
  137: "aips/aip-137-post-quantum-aptos-accounts-via-slh-dsa-sha2-128s.md",
  138: "aips/aip-138-move-aborts-with-message.md",
  142: "aips/aip-142-public-structs-and-enums.md",
  144: "aips/aip-144-encrypted-mempool.md",
  146: "aips/aip-146-staking-based-transaction-limits.md",
};

export const APTOS_FEATURE_FLAGS: ReadonlyArray<AptosFeatureFlag> = [
  {id: 1, name: "Code Dependency Check"},
  {id: 2, name: "Treat Friend As Private"},
  {id: 3, name: "SHA-512 / RIPEMD-160 Natives", aip: 16},
  {id: 4, name: "Aptos Stdlib Chain ID Native"},
  {id: 5, name: "VM Binary Format v6"},
  {id: 6, name: "Collect & Distribute Gas Fees (deprecated)", aip: 7},
  {id: 7, name: "Multi-Ed25519 PK Validate v2", aip: 16},
  {id: 8, name: "Blake2b-256 Native", aip: 16},
  {id: 9, name: "Resource Groups", aip: 9},
  {id: 10, name: "Multisig Accounts", aip: 12},
  {id: 11, name: "Delegation Pools", aip: 6},
  {id: 12, name: "Cryptography Algebra Natives", aip: 20},
  {id: 13, name: "BLS12-381 Structures", aip: 20},
  {id: 14, name: "Ed25519 Pubkey Validate Returns False", aip: 23},
  {id: 15, name: "Struct Constructors", aip: 25},
  {id: 16, name: "Periodical Reward Rate Decrease", aip: 30},
  {id: 17, name: "Partial Governance Voting", aip: 28},
  {id: 18, name: "Signature Checker v2 (rolled out)"},
  {id: 19, name: "Storage Slot Metadata"},
  {id: 20, name: "Charge Invariant Violation", aip: 35},
  {id: 21, name: "Delegation Pool Partial Governance Voting", aip: 28},
  {id: 22, name: "Gas Payer Enabled", aip: 39},
  {id: 23, name: "Aptos Unique Identifiers", aip: 36},
  {id: 24, name: "Bulletproofs Natives", aip: 46},
  {id: 25, name: "Signer Native Format Fix"},
  {id: 26, name: "Module Events", aip: 44},
  {id: 27, name: "Emit Fee Statement"},
  {id: 28, name: "Storage Deletion Refund", aip: 32},
  {id: 29, name: "Signature Checker v2 Script Fix"},
  {id: 30, name: "Aggregator V2 API", aip: 47},
  {id: 31, name: "Safer Resource Groups"},
  {id: 32, name: "Safer Metadata"},
  {id: 33, name: "Single-Sender Authenticator", aip: 55},
  {id: 34, name: "Sponsored Automatic Account v1 Creation", aip: 52},
  {id: 35, name: "Fee Payer Account Optional", aip: 53},
  {id: 36, name: "Aggregator V2 Delayed Fields", aip: 47},
  {id: 37, name: "Concurrent Token v2", aip: 43},
  {id: 38, name: "Limit Max Identifier Length"},
  {id: 39, name: "Operator Beneficiary Change", aip: 51},
  {id: 40, name: "VM Binary Format v7"},
  {id: 41, name: "Resource Groups Split in VM ChangeSet", aip: 47},
  {id: 42, name: "Commission Change Delegation Pool", aip: 50},
  {id: 43, name: "BN254 Structures", aip: 86},
  {id: 44, name: "WebAuthn Signature", aip: 66},
  {id: 45, name: "Reconfigure With DKG (deprecated)", aip: 79},
  {id: 46, name: "Keyless Accounts", aip: 61},
  {id: 47, name: "Keyless But ZK-less Accounts", aip: 61},
  {id: 48, name: "Remove Detailed Error From Hash (deprecated)"},
  {id: 49, name: "JWK Consensus", aip: 67},
  {id: 50, name: "Concurrent Fungible Assets", aip: 70},
  {id: 51, name: "Refundable Bytes", aip: 65},
  {id: 52, name: "Object Code Deployment", aip: 54},
  {id: 53, name: "Max Object Nesting Check"},
  {id: 54, name: "Keyless Accounts With Passkeys", aip: 61},
  {id: 55, name: "Multisig v2 Enhancement", aip: 77},
  {id: 56, name: "Delegation Pool Allowlisting", aip: 31},
  {id: 57, name: "Module Event Migration", aip: 71},
  {id: 58, name: "Reject Unstable Bytecode (rolled out)"},
  {id: 59, name: "Transaction Context Extension", aip: 82},
  {id: 60, name: "Coin → Fungible Asset Migration", aip: 63},
  {id: 61, name: "Primary APT Fungible Store at User Address", aip: 63},
  {id: 62, name: "Object Native Derived Address (rolled out)", aip: 85},
  {id: 63, name: "Dispatchable Fungible Asset", aip: 73},
  {id: 64, name: "New Accounts Default to FA APT Store", aip: 85},
  {id: 65, name: "Operations Default to FA APT Store", aip: 85},
  {id: 66, name: "Aggregator V2 Is-At-Least API (rolled out)", aip: 87},
  {id: 67, name: "Concurrent Fungible Balance", aip: 70},
  {id: 68, name: "Default to Concurrent Fungible Balance", aip: 70},
  {id: 69, name: "Limit VM Type Size (rolled out)"},
  {id: 70, name: "Abort If Multisig Payload Mismatch"},
  {id: 71, name: "Disallow User Natives (rolled out)"},
  {id: 72, name: "Allow Serialized Script Args"},
  {id: 73, name: "Use Compatibility Checker v2 (rolled out)"},
  {id: 74, name: "Enable Enum Types", aip: 91},
  {id: 75, name: "Enable Resource Access Control (deprecated)", aip: 56},
  {id: 76, name: "Reject Unstable Bytecode for Script (rolled out)"},
  {id: 77, name: "Federated Keyless", aip: 96},
  {id: 78, name: "Transaction Simulation Enhancement", aip: 92},
  {id: 79, name: "Collection Owner", aip: 72},
  {id: 80, name: "Native Memory Operations (rolled out)", aip: 105},
  {id: 81, name: "Loader v2 (rolled out)", aip: 107},
  {id: 82, name: "Disallow init_module to Publish Modules (rolled out)"},
  {id: 83, name: "Call Tree & Instruction VM Cache"},
  {id: 84, name: "Permissioned Signer (deprecated)", aip: 103},
  {id: 85, name: "Account Abstraction", aip: 104},
  {id: 86, name: "VM Binary Format v8", aip: 112},
  {id: 87, name: "Bulletproofs Batch Natives"},
  {id: 88, name: "Derivable Account Abstraction", aip: 113},
  {id: 89, name: "Enable Function Values", aip: 112},
  {id: 90, name: "New Accounts Default to FA Store", aip: 63},
  {id: 91, name: "Default Account Resource", aip: 115},
  {id: 92, name: "JWK Consensus Per-Key Mode"},
  {id: 93, name: "Transaction Payload v2", aip: 129},
  {id: 94, name: "Orderless Transactions", aip: 123},
  {id: 95, name: "Lazy Loading", aip: 127},
  {id: 96, name: "Calculate Transaction Fee For Distribution", aip: 126},
  {id: 97, name: "Distribute Transaction Fee", aip: 126},
  {id: 98, name: "Monotonically Increasing Counter", aip: 135},
  {id: 99, name: "Capture Option (deprecated)"},
  {id: 100, name: "Trusted Code Optimizations", aip: 134},
  {id: 101, name: "Enum Option", aip: 134},
  {id: 102, name: "VM Binary Format v9", aip: 130},
  {id: 103, name: "Framework Option", aip: 134},
  {id: 104, name: "Session Continuation"},
  {id: 105, name: "Function Reflection", aip: 133},
  {id: 106, name: "VM Binary Format v10", aip: 138},
  {id: 107, name: "SLH-DSA-SHA2-128s Signature", aip: 137},
  {id: 108, name: "Encrypted Transactions", aip: 144},
  {id: 109, name: "Public Struct & Enum Args", aip: 142},
  {id: 110, name: "Multisig Script", aip: 128},
  {id: 111, name: "Transaction Limits", aip: 146},
  {id: 112, name: "Versioned Transaction Validation"},
  {id: 113, name: "Storage Slot Natives"},
  {id: 114, name: "Allow Friend Entry Visibility Downgrade"},
  // 115 is unassigned in aptos-core's FeatureFlag enum.
  {id: 116, name: "Hotness in Epilogue"},
  {id: 117, name: "Transaction Info v1"},
  {id: 118, name: "Trading Native", aip: 120},
  {id: 119, name: "Native Position", aip: 120},
  {id: 120, name: "Native Orderbook", aip: 120},
  {id: 121, name: "Native Collateral", aip: 120},
  {id: 122, name: "Compute Trading Native State Roots", aip: 120},
  {id: 123, name: "Hot State Root in Transaction Info"},
  {id: 124, name: "Gas Refund FA Mint"},
  {id: 125, name: "Function Value Dispatch"},
  {id: 126, name: "Disable Closure BCS Serialization"},
  {id: 127, name: "Lazy Module Initialization"},
  {id: 128, name: "Enable MonoMove"},
  {id: 129, name: "Check Function Type Abilities"},
  {id: 130, name: "Disable Eager Module Initialization"},
  {id: 131, name: "Check Phantom Params Behind References"},
  {id: 132, name: "Check Borrow Field Handle Shape"},
  {id: 133, name: "ML-DSA-44 Signature"},
];

const FEATURE_FLAG_BY_ID = new Map<number, AptosFeatureFlag>(
  APTOS_FEATURE_FLAGS.map((f) => [f.id, f]),
);

export function hasStaticFeatureFlagLabel(id: number): boolean {
  return FEATURE_FLAG_BY_ID.has(id);
}

export function getFeatureFlagName(id: number): string {
  return FEATURE_FLAG_BY_ID.get(id)?.name ?? `Feature #${id}`;
}

export function getFeatureFlagAip(id: number): number | undefined {
  return FEATURE_FLAG_BY_ID.get(id)?.aip;
}

export function getAipGithubUrl(aipNumber: number): string | undefined {
  const path = AIP_PATHS_BY_NUMBER[aipNumber];
  return path ? `${AIP_GITHUB_BASE_URL}/${path}` : undefined;
}

export function getFeatureFlagAipUrl(id: number): string | undefined {
  const aip = getFeatureFlagAip(id);
  return aip !== undefined ? getAipGithubUrl(aip) : undefined;
}

/**
 * Decode the hex-encoded feature bitmap stored at
 * `0x1::features::Features.features` into the list of enabled feature IDs.
 *
 * The bitmap is a `vector<u8>` rendered by the node API as `"0x..."`. Bit
 * `(id % 8)` of byte `id / 8` is set when feature `id` is enabled.
 */
export function decodeFeatureBitmap(hex: string): number[] {
  const cleaned = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (cleaned.length === 0 || cleaned.length % 2 !== 0) return [];
  const enabled: number[] = [];
  for (let byteIndex = 0; byteIndex < cleaned.length / 2; byteIndex++) {
    const byte = parseInt(cleaned.slice(byteIndex * 2, byteIndex * 2 + 2), 16);
    if (Number.isNaN(byte)) return [];
    for (let bit = 0; bit < 8; bit++) {
      if ((byte & (1 << bit)) !== 0) {
        enabled.push(byteIndex * 8 + bit);
      }
    }
  }
  return enabled;
}
