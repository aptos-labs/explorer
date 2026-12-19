import {describe, expect, it} from "vitest";
import {
  AIP_PATHS_BY_NUMBER,
  APTOS_FEATURE_FLAGS,
  decodeFeatureBitmap,
  getAipGithubUrl,
  getFeatureFlagAip,
  getFeatureFlagAipUrl,
  getFeatureFlagName,
  hasStaticFeatureFlagLabel,
} from "./aptosFeatureFlags";

describe("decodeFeatureBitmap", () => {
  it("returns empty array for empty input", () => {
    expect(decodeFeatureBitmap("")).toEqual([]);
    expect(decodeFeatureBitmap("0x")).toEqual([]);
  });

  it("returns empty array for malformed hex", () => {
    expect(decodeFeatureBitmap("0x1")).toEqual([]); // odd length
    expect(decodeFeatureBitmap("0xZZ")).toEqual([]);
  });

  it("decodes byte-0 bits as low-numbered features", () => {
    // 0x01 = bit 0 of byte 0 → feature 0
    expect(decodeFeatureBitmap("0x01")).toEqual([0]);
    // 0x80 = bit 7 of byte 0 → feature 7
    expect(decodeFeatureBitmap("0x80")).toEqual([7]);
    // 0xff = all of byte 0 → features 0..7
    expect(decodeFeatureBitmap("0xff")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("decodes higher-byte bits at the right offset", () => {
    // 0x0001 → bit 0 of byte 1 → feature 8
    expect(decodeFeatureBitmap("0x0001")).toEqual([8]);
    // 0x000004 → bit 2 of byte 2 → feature 18
    expect(decodeFeatureBitmap("0x000004")).toEqual([18]);
  });

  it("matches the Move test_feature_sets reference (features 1, 5, 17, 23)", () => {
    // Move test sets bits 1, 5, 17, 23.
    //   byte 0 = 0b00100010 = 0x22  (bits 1 and 5)
    //   byte 1 = 0b00000000 = 0x00
    //   byte 2 = 0b10000010 = 0x82  (bits 17 and 23)
    expect(decodeFeatureBitmap("0x220082")).toEqual([1, 5, 17, 23]);
  });

  it("works without the 0x prefix", () => {
    expect(decodeFeatureBitmap("01")).toEqual([0]);
  });
});

describe("getFeatureFlagName", () => {
  it("returns the registered name for known IDs", () => {
    expect(getFeatureFlagName(9)).toBe("Resource Groups");
    expect(getFeatureFlagName(46)).toBe("Keyless Accounts");
    expect(getFeatureFlagName(75)).toBe(
      "Enable Resource Access Control (deprecated)",
    );
    expect(getFeatureFlagName(84)).toBe("Permissioned Signer (deprecated)");
    expect(getFeatureFlagName(112)).toBe("Versioned Transaction Validation");
    expect(getFeatureFlagName(113)).toBe("Storage Slot Natives");
    expect(getFeatureFlagName(128)).toBe("Enable MonoMove");
    expect(getFeatureFlagName(130)).toBe("Disable Eager Module Initialization");
    expect(getFeatureFlagName(131)).toBe(
      "Check Phantom Params Behind References",
    );
    expect(getFeatureFlagName(132)).toBe("Check Borrow Field Handle Shape");
    expect(getFeatureFlagName(133)).toBe("ML-DSA-44 Signature");
  });

  it("returns a fallback for unknown IDs so they are still surfaced", () => {
    // 115 is intentionally unassigned in aptos-core.
    expect(getFeatureFlagName(115)).toBe("Feature #115");
    expect(getFeatureFlagName(9999)).toBe("Feature #9999");
  });
});

describe("hasStaticFeatureFlagLabel", () => {
  it("is true for curated IDs and false for unknown", () => {
    expect(hasStaticFeatureFlagLabel(112)).toBe(true);
    expect(hasStaticFeatureFlagLabel(132)).toBe(true);
    expect(hasStaticFeatureFlagLabel(133)).toBe(true);
    expect(hasStaticFeatureFlagLabel(115)).toBe(false);
    expect(hasStaticFeatureFlagLabel(9999)).toBe(false);
  });
});

describe("feature flag AIP links", () => {
  it("returns the AIP number and canonical GitHub URL for AIP-tied flags", () => {
    expect(getFeatureFlagAip(9)).toBe(9);
    expect(getFeatureFlagAipUrl(9)).toBe(
      "https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-009-resource-groups.md",
    );
    expect(getFeatureFlagAip(46)).toBe(61);
    expect(getFeatureFlagAipUrl(46)).toBe(
      "https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-061-keyless-accounts.md",
    );
    expect(getFeatureFlagAip(118)).toBe(120);
    expect(getFeatureFlagAipUrl(118)).toBe(
      "https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-120-trading-engine-on-aptos.md",
    );
  });

  it("returns undefined for flags without an AIP or unknown IDs", () => {
    expect(getFeatureFlagAip(1)).toBeUndefined();
    expect(getFeatureFlagAipUrl(1)).toBeUndefined();
    expect(getFeatureFlagAip(9999)).toBeUndefined();
    expect(getFeatureFlagAipUrl(9999)).toBeUndefined();
    expect(getAipGithubUrl(9999)).toBeUndefined();
  });

  it("registers a valid GitHub path for every AIP referenced in APTOS_FEATURE_FLAGS", () => {
    for (const flag of APTOS_FEATURE_FLAGS) {
      if (flag.aip !== undefined) {
        const path = AIP_PATHS_BY_NUMBER[flag.aip];
        expect(
          path,
          `Missing AIP_PATHS_BY_NUMBER entry for AIP-${flag.aip} (flag ${flag.id})`,
        ).toMatch(/^aips\/aip-\d{3}-.*\.md$/);
        expect(getFeatureFlagAipUrl(flag.id)).toBe(
          `https://github.com/aptos-foundation/AIPs/blob/main/${path}`,
        );
      }
    }
  });
});
