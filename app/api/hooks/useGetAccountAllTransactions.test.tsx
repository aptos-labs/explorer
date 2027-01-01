// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-006 — Account transactions hooks error exposure and caching
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, renderHook, waitFor} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {
  useGetAccountAllTransactionCount,
  useGetAccountAllTransactionVersions,
  useGetAccountTransactionsByFunctionCount,
  useGetAccountTransactionVersionsByFunction,
  useGetAllAccountTransactionVersions,
} from "./useGetAccountAllTransactions";

const mockQueryIndexer = vi.fn();

vi.mock("../../global-config", () => ({
  useSdkV2Client: () => ({queryIndexer: mockQueryIndexer}),
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

function QueryWrapper({
  client,
  children,
}: {
  client: QueryClient;
  children: React.ReactNode;
}) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("FEAT-ACCOUNT-006 — useGetAccountAllTransactions hooks", () => {
  const addr =
    "0x0000000000000000000000000000000000000000000000000000000000000001";

  afterEach(() => {
    cleanup();
    mockQueryIndexer.mockReset();
  });

  it("returns versions on success and exposes isError + refetch on failure", async () => {
    mockQueryIndexer.mockRejectedValueOnce(new Error("indexer timeout"));
    const client = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });

    const {result} = renderHook(
      () => useGetAccountAllTransactionVersions(addr, 25, 0),
      {
        wrapper: ({children}) => (
          <QueryWrapper client={client}>{children}</QueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.versions).toEqual([]);

    mockQueryIndexer.mockResolvedValueOnce({
      account_transactions: [
        {transaction_version: 200},
        {transaction_version: 199},
      ],
    });
    await result.current.refetch();

    await waitFor(() => {
      expect(result.current.isError).toBe(false);
      expect(result.current.versions).toEqual([200, 199]);
    });
  });

  it("returns empty versions when indexer returns a non-array rows payload", async () => {
    mockQueryIndexer.mockResolvedValueOnce({account_transactions: null});
    const client = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });

    const {result} = renderHook(
      () => useGetAccountAllTransactionVersions(addr, 25, 0),
      {
        wrapper: ({children}) => (
          <QueryWrapper client={client}>{children}</QueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.versions).toEqual([]);
  });

  it("returns transaction count from useGetAccountAllTransactionCount", async () => {
    mockQueryIndexer.mockResolvedValueOnce({
      account_transactions_aggregate: {aggregate: {count: 42}},
    });
    const client = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });

    const {result} = renderHook(() => useGetAccountAllTransactionCount(addr), {
      wrapper: ({children}) => (
        <QueryWrapper client={client}>{children}</QueryWrapper>
      ),
    });

    await waitFor(() => {
      expect(result.current.count).toBe(42);
    });
    expect(result.current.isError).toBe(false);
  });

  it("loads all versions and function-filtered versions + counts", async () => {
    const client = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });

    mockQueryIndexer.mockResolvedValueOnce({
      account_transactions: [{transaction_version: 500}],
    });
    const allHook = renderHook(
      () => useGetAllAccountTransactionVersions(addr),
      {
        wrapper: ({children}) => (
          <QueryWrapper client={client}>{children}</QueryWrapper>
        ),
      },
    );
    await waitFor(() => {
      expect(allHook.result.current.versions).toEqual([500]);
    });

    const filter = {address: "0x1", module: "coin", functionName: "transfer"};
    mockQueryIndexer
      .mockResolvedValueOnce({
        user_transactions_aggregate: {aggregate: {count: 3}},
      })
      .mockResolvedValueOnce({
        user_transactions: [{version: 300}, {version: 299}],
      });

    const fnCountHook = renderHook(
      () => useGetAccountTransactionsByFunctionCount(addr, filter),
      {
        wrapper: ({children}) => (
          <QueryWrapper client={client}>{children}</QueryWrapper>
        ),
      },
    );
    const fnVersionsHook = renderHook(
      () => useGetAccountTransactionVersionsByFunction(addr, filter, 25, 0),
      {
        wrapper: ({children}) => (
          <QueryWrapper client={client}>{children}</QueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(fnCountHook.result.current).toBe(3);
      expect(fnVersionsHook.result.current.versions).toEqual([300, 299]);
    });
  });
});
