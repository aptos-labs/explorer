import {describe, expect, it} from "vitest";
import {
  MAX_CONCURRENT_CONFIDENTIAL_VIEWS,
  runWithConfidentialViewConcurrencyLimit,
} from "./useAccountHasConfidentialStores";

// Covers M4 — confidential store view queries are bounded to avoid firing 20
// simultaneous /v1/view RPCs on account Coins/FA tabs.

describe("runWithConfidentialViewConcurrencyLimit", () => {
  it("caps in-flight tasks at MAX_CONCURRENT_CONFIDENTIAL_VIEWS", async () => {
    let active = 0;
    let maxActive = 0;

    const tasks = Array.from({length: 20}, (_, idx) =>
      runWithConfidentialViewConcurrencyLimit(async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 10));
        active -= 1;
        return idx;
      }),
    );

    const results = await Promise.all(tasks);
    expect(results).toHaveLength(20);
    expect(maxActive).toBeLessThanOrEqual(MAX_CONCURRENT_CONFIDENTIAL_VIEWS);
    expect(maxActive).toBeGreaterThan(1);
  });

  it("releases its slot when a task rejects so queued tasks still proceed", async () => {
    const settled = await Promise.allSettled([
      runWithConfidentialViewConcurrencyLimit(async () => {
        throw new Error("boom");
      }, 1),
      runWithConfidentialViewConcurrencyLimit(async () => "recovered", 1),
    ]);

    expect(settled[0]?.status).toBe("rejected");
    expect(settled[1]).toEqual({status: "fulfilled", value: "recovered"});
  });
});
