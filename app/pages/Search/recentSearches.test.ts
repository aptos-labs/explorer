// @vitest-environment jsdom
import {beforeEach, describe, expect, it} from "vitest";
import {
  addRecentSearch,
  getRecentSearches,
  removeRecentSearch,
} from "./recentSearches";

describe("recentSearches", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("stores, deduplicates, and caps recent searches per network", () => {
    for (let i = 1; i <= 7; i++) {
      addRecentSearch("mainnet", `Account 0x${i}`, `/account/0x${i}`);
    }

    const mainnet = getRecentSearches("mainnet");
    expect(mainnet).toHaveLength(5);
    expect(mainnet[0]).toEqual({
      label: "Account 0x7",
      to: "/account/0x7",
      network: "mainnet",
    });

    // Re-adding an existing target moves it to the top without duplicating
    addRecentSearch("mainnet", "Account 0x4", "/account/0x4");
    const deduped = getRecentSearches("mainnet");
    expect(deduped).toHaveLength(5);
    expect(deduped[0].to).toBe("/account/0x4");
  });

  it("isolates entries by network and removes individual entries", () => {
    addRecentSearch("mainnet", "0x1", "/account/0x1");
    addRecentSearch("testnet", "0x2", "/account/0x2");

    expect(getRecentSearches("mainnet")).toHaveLength(1);
    expect(getRecentSearches("testnet")).toHaveLength(1);

    removeRecentSearch("mainnet", "/account/0x1");
    expect(getRecentSearches("mainnet")).toHaveLength(0);
    expect(getRecentSearches("testnet")).toHaveLength(1);
  });

  it("rejects non-relative routes and handles corrupt storage safely", () => {
    addRecentSearch("mainnet", "External", "https://evil.example");
    expect(getRecentSearches("mainnet")).toHaveLength(0);

    window.localStorage.setItem(
      "aptos-explorer-recent-searches",
      "{not valid json",
    );
    expect(getRecentSearches("mainnet")).toEqual([]);
  });
});
