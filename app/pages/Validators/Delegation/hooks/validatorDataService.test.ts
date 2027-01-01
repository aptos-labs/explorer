import {beforeEach, describe, expect, it, vi} from "vitest";
import type {AptosClient} from "../../../../api/legacyClient";
import {Network} from "../../../../constants";

// Covers FEAT-VALIDATORS-003 — Delegation validators table loading behavior.
//
// Regression: when a wallet was connected, the table issued one
// `0x1::delegation_pool::get_stake` view call per validator (~150 on
// mainnet) sequentially, blocking the entire list from rendering for up
// to a minute. The fix is to first query the indexer for the small set
// of pools the user has any position in, and only call `get_stake` for
// those.

const queryIndexerMock = vi.fn();

vi.mock("../../../../global-config", () => ({
  getCachedV2Client: () => ({
    queryIndexer: queryIndexerMock,
  }),
}));

// Re-import after mocks are in place.
import {
  getBatchUserStakes,
  USER_STAKE_FETCH_CONCURRENCY,
} from "./validatorDataService";

const POOL_A =
  "0x000000000000000000000000000000000000000000000000000000000000000a";
const POOL_B =
  "0x000000000000000000000000000000000000000000000000000000000000000b";
const POOL_C =
  "0x000000000000000000000000000000000000000000000000000000000000000c";
const USER = "0x1";

describe("getBatchUserStakes", () => {
  beforeEach(() => {
    queryIndexerMock.mockReset();
  });

  it("returns zeros and never calls the view function when the wallet has no delegator positions", async () => {
    queryIndexerMock.mockResolvedValue({delegator_distinct_pool: []});
    const view = vi.fn();
    const client = {view} as unknown as AptosClient;

    const result = await getBatchUserStakes(
      USER,
      [POOL_A, POOL_B, POOL_C],
      client,
      Network.MAINNET,
    );

    expect(result).toEqual([0, 0, 0]);
    expect(view).not.toHaveBeenCalled();
    expect(queryIndexerMock).toHaveBeenCalledTimes(1);
  });

  it("only calls the view function for pools the wallet actually delegates to", async () => {
    queryIndexerMock.mockResolvedValue({
      delegator_distinct_pool: [{pool_address: POOL_B}],
    });
    const view = vi.fn(async (payload: {arguments: unknown[]}) => {
      const pool = payload.arguments[0] as string;
      if (pool === POOL_B) {
        // 1 APT in OCTAs across two sub-pools.
        return ["60000000", "40000000", "0"];
      }
      throw new Error(`Unexpected view call for pool ${pool}`);
    });
    const client = {view} as unknown as AptosClient;

    const result = await getBatchUserStakes(
      USER,
      [POOL_A, POOL_B, POOL_C],
      client,
      Network.MAINNET,
    );

    expect(result).toEqual([0, 1, 0]);
    expect(view).toHaveBeenCalledTimes(1);
    expect(view.mock.calls[0]?.[0]).toMatchObject({
      function: "0x1::delegation_pool::get_stake",
      arguments: [POOL_B, USER],
    });
  });

  it("propagates indexer failures instead of silently caching zeros", async () => {
    queryIndexerMock.mockRejectedValue(
      Object.assign(new Error("indexer down"), {status: 503}),
    );
    const view = vi.fn();
    const client = {view} as unknown as AptosClient;

    await expect(
      getBatchUserStakes(USER, [POOL_A, POOL_B], client, Network.MAINNET),
    ).rejects.toThrow("indexer down");
    expect(view).not.toHaveBeenCalled();
  });

  it("propagates rate-limit (429) view failures instead of swallowing them as zero", async () => {
    queryIndexerMock.mockResolvedValue({
      delegator_distinct_pool: [{pool_address: POOL_A}, {pool_address: POOL_B}],
    });
    const view = vi.fn(async (payload: {arguments: unknown[]}) => {
      const pool = payload.arguments[0] as string;
      if (pool === POOL_A) {
        throw Object.assign(new Error("rate limited"), {status: 429});
      }
      if (pool === POOL_B) return ["100000000"];
      return ["0"];
    });
    const client = {view} as unknown as AptosClient;

    await expect(
      getBatchUserStakes(
        USER,
        [POOL_A, POOL_B, POOL_C],
        client,
        Network.MAINNET,
      ),
    ).rejects.toThrow("rate limited");
  });

  it("treats individual 404 view failures as zero without failing the batch", async () => {
    queryIndexerMock.mockResolvedValue({
      delegator_distinct_pool: [{pool_address: POOL_A}, {pool_address: POOL_B}],
    });
    const view = vi.fn(async (payload: {arguments: unknown[]}) => {
      const pool = payload.arguments[0] as string;
      if (pool === POOL_A) {
        throw Object.assign(new Error("Not found"), {status: 404});
      }
      if (pool === POOL_B) return ["100000000"];
      return ["0"];
    });
    const client = {view} as unknown as AptosClient;
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const result = await getBatchUserStakes(
      USER,
      [POOL_A, POOL_B, POOL_C],
      client,
      Network.MAINNET,
    );

    expect(result).toEqual([0, 1, 0]);
    expect(view).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it("caps concurrent get_stake view calls at USER_STAKE_FETCH_CONCURRENCY", async () => {
    const pools = Array.from(
      {length: 14},
      (_, i) => `0x${(i + 1).toString(16).padStart(64, "0")}`,
    );
    queryIndexerMock.mockResolvedValue({
      delegator_distinct_pool: pools.map((pool_address) => ({pool_address})),
    });

    let active = 0;
    let maxActive = 0;
    const view = vi.fn(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return ["100000000"];
    });
    const client = {view} as unknown as AptosClient;

    const result = await getBatchUserStakes(
      USER,
      pools,
      client,
      Network.MAINNET,
    );

    expect(result).toEqual(Array(14).fill(1));
    expect(view).toHaveBeenCalledTimes(14);
    expect(maxActive).toBeLessThanOrEqual(USER_STAKE_FETCH_CONCURRENCY);
    expect(maxActive).toBeGreaterThan(1);
  });

  it("returns an empty array when there are no validator addresses to look up", async () => {
    const view = vi.fn();
    const client = {view} as unknown as AptosClient;

    const result = await getBatchUserStakes(USER, [], client, Network.MAINNET);

    expect(result).toEqual([]);
    expect(view).not.toHaveBeenCalled();
    expect(queryIndexerMock).not.toHaveBeenCalled();
  });
});
