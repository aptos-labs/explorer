import type {Block} from "@aptos-labs/ts-sdk";
import {QueryClient} from "@tanstack/react-query";
import {describe, expect, it, vi} from "vitest";
import {fetchRecentBlocksWithCache} from "./useGetMostRecentBlocks";

// Covers M5 — overlapping recent-block ranges reuse and populate individual
// `["block", height, false, networkValue]` cache entries.

function makeBlock(height: number): Block {
  return {
    block_height: String(height),
    block_hash: `0x${height.toString(16)}`,
    block_timestamp: String(1_700_000_000_000_000 + height * 1_000_000),
    first_version: String(height * 10),
    last_version: String(height * 10 + 9),
  };
}

describe("fetchRecentBlocksWithCache", () => {
  it("reuses cached individual blocks and populates cache for newly fetched heights", async () => {
    const queryClient = new QueryClient();
    const networkValue = "https://api.mainnet.aptoslabs.com/v1";

    // Pre-populate heights 100 (without txns) and 99 (with txns)
    queryClient.setQueryData(
      ["block", 100, false, networkValue],
      makeBlock(100),
    );
    queryClient.setQueryData(["block", 99, true, networkValue], makeBlock(99));

    const fetchBlock = vi.fn(async (height: number) => makeBlock(height));

    const blocks = await fetchRecentBlocksWithCache(
      queryClient,
      100,
      5,
      networkValue,
      fetchBlock,
    );

    expect(blocks.map((b) => b.block_height)).toEqual([
      "100",
      "99",
      "98",
      "97",
      "96",
    ]);
    // Only missing heights 98, 97, 96 were fetched.
    expect(fetchBlock).toHaveBeenCalledTimes(3);
    expect(fetchBlock.mock.calls.map(([h]) => h)).toEqual([98, 97, 96]);

    // Newly fetched heights are now cached under individual block keys.
    expect(
      queryClient.getQueryData<Block>(["block", 98, false, networkValue])
        ?.block_height,
    ).toBe("98");

    // Overlapping window [102..98] only fetches 102 and 101.
    fetchBlock.mockClear();
    const nextWindow = await fetchRecentBlocksWithCache(
      queryClient,
      102,
      5,
      networkValue,
      fetchBlock,
    );
    expect(nextWindow.map((b) => b.block_height)).toEqual([
      "102",
      "101",
      "100",
      "99",
      "98",
    ]);
    expect(fetchBlock).toHaveBeenCalledTimes(2);
    expect(fetchBlock.mock.calls.map(([h]) => h)).toEqual([102, 101]);
  });
});
