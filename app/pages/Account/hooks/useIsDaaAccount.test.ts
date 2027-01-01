// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-001 — skip Indexer DAA probe when sequence_number === "0" or layout unsettled
import {renderHook} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

const mockUseGetUserTransactionFunctionInfo = vi.fn();

vi.mock("../../../api/hooks/useUserTransactionFunctionInfo", () => ({
  useGetUserTransactionFunctionInfo: (...args: unknown[]) =>
    mockUseGetUserTransactionFunctionInfo(...args),
}));

import {shouldProbeDaaAccount, useIsDaaAccount} from "./useIsDaaAccount";

describe("shouldProbeDaaAccount", () => {
  const addr = "0x1234";

  it("skips when address is missing or entity is not a standard account", () => {
    expect(shouldProbeDaaAccount({address: ""})).toBe(false);
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        isObject: true,
      }),
    ).toBe(false);
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        isToken: true,
      }),
    ).toBe(false);
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        isMultisig: true,
      }),
    ).toBe(false);
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        notFoundOnNetwork: true,
      }),
    ).toBe(false);
  });

  it("skips while layout probes are still pending", () => {
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: false,
      }),
    ).toBe(false);
  });

  it("skips standard accounts with sequence_number === '0' and probes when sequence_number > 0", () => {
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        sequenceNumber: "0",
      }),
    ).toBe(false);

    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        sequenceNumber: "1",
      }),
    ).toBe(true);
  });

  it("skips stateless accounts without sent transactions and probes stateless accounts that sent a tx", () => {
    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        hasSentTransactions: false,
      }),
    ).toBe(false);

    expect(
      shouldProbeDaaAccount({
        address: addr,
        layoutFetched: true,
        hasSentTransactions: true,
      }),
    ).toBe(true);
  });
});

describe("useIsDaaAccount", () => {
  afterEach(() => {
    mockUseGetUserTransactionFunctionInfo.mockReset();
  });

  it("disables the GraphQL query when sequenceNumber is '0'", () => {
    mockUseGetUserTransactionFunctionInfo.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: undefined,
    });

    const {result} = renderHook(() =>
      useIsDaaAccount("0x1", {enabled: true, sequenceNumber: "0"}),
    );

    expect(result.current).toBe(false);
    expect(mockUseGetUserTransactionFunctionInfo).toHaveBeenCalledWith(
      1,
      "0x1",
      {enabled: false},
    );
  });

  it("detects Solana and Ethereum derivable accounts when enabled", () => {
    mockUseGetUserTransactionFunctionInfo.mockReturnValueOnce({
      data: [
        {
          signature: {
            function_info:
              "0000000000000000000000000000000000000000000000000000000000000001::solana_derivable_account::authenticate",
          },
          version: 100,
        },
      ],
      isLoading: false,
      error: undefined,
    });

    const solana = renderHook(() =>
      useIsDaaAccount("0xsol", {enabled: true, sequenceNumber: "2"}),
    );
    expect(solana.result.current).toBe(true);
    expect(mockUseGetUserTransactionFunctionInfo).toHaveBeenCalledWith(
      1,
      "0xsol",
      {enabled: true},
    );

    mockUseGetUserTransactionFunctionInfo.mockReturnValueOnce({
      data: [
        {
          signature: {
            function_info:
              "0000000000000000000000000000000000000000000000000000000000000001::ethereum_derivable_account::authenticate",
          },
          version: 101,
        },
      ],
      isLoading: false,
      error: undefined,
    });

    const eth = renderHook(() => useIsDaaAccount("0xeth", {enabled: true}));
    expect(eth.result.current).toBe(true);
  });
});
