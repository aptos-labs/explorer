// @vitest-environment jsdom
// Covers FEAT-ANALYTICS-001 — Home TPS hook gates block queries until block height >= 600
import {renderHook} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {
  TPS_BLOCK_GC_TIME,
  useGetTPSByBlockHeight,
} from "./useGetTPSByBlockHeight";

const mockUseGetBlockByHeight = vi.fn();

vi.mock("./useGetBlock", () => ({
  useGetBlockByHeight: (args: {
    height: number;
    withTransactions?: boolean;
    enabled?: boolean;
    gcTime?: number;
  }) => mockUseGetBlockByHeight(args),
}));

describe("useGetTPSByBlockHeight", () => {
  afterEach(() => {
    mockUseGetBlockByHeight.mockReset();
  });

  it("disables both block queries when currentBlockHeight is undefined or below 600", () => {
    mockUseGetBlockByHeight.mockReturnValue({data: undefined});

    const {result: undefinedRes} = renderHook(() =>
      useGetTPSByBlockHeight(undefined),
    );
    expect(undefinedRes.current.tps).toBeNull();
    expect(mockUseGetBlockByHeight).toHaveBeenCalledWith({
      height: 0,
      withTransactions: false,
      enabled: false,
      gcTime: TPS_BLOCK_GC_TIME,
    });

    mockUseGetBlockByHeight.mockClear();

    const {result: lowRes} = renderHook(() => useGetTPSByBlockHeight(599));
    expect(lowRes.current.tps).toBeNull();
    for (const [call] of mockUseGetBlockByHeight.mock.calls) {
      expect(call.enabled).toBe(false);
    }
  });

  it("fetches start and end blocks and computes TPS once block height >= 600", () => {
    mockUseGetBlockByHeight.mockImplementation(({height}: {height: number}) => {
      if (height === 400) {
        return {
          data: {
            block_timestamp: "1700000000000000",
            last_version: "1000",
          },
        };
      }
      if (height === 1000) {
        return {
          data: {
            block_timestamp: "1700000010000000",
            last_version: "3500",
          },
        };
      }
      return {data: undefined};
    });

    const {result} = renderHook(() => useGetTPSByBlockHeight(1000));
    expect(result.current.tps).toBe(250);
    expect(mockUseGetBlockByHeight).toHaveBeenCalledWith({
      height: 400,
      withTransactions: false,
      enabled: true,
      gcTime: TPS_BLOCK_GC_TIME,
    });
    expect(mockUseGetBlockByHeight).toHaveBeenCalledWith({
      height: 1000,
      withTransactions: false,
      enabled: true,
      gcTime: TPS_BLOCK_GC_TIME,
    });
  });
});
