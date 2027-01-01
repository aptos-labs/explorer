// @vitest-environment jsdom
// Covers FEAT-ACCOUNT-002 / FEAT-ACCOUNT-007 — Bounded account coin queries
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, renderHook, waitFor} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {AptosSdkClient} from "../aptosSdkClient";
import {
  type FaBalance,
  fetchAccountNonZeroCoins,
  fetchAllAccountCoins,
  NON_ZERO_COINS_PAGE_SIZE,
  useGetAccountCoins,
  useGetAccountNonZeroCoins,
  useGetAllAccountCoins,
} from "./useGetAccountCoins";

const mockHookQueryIndexer = vi.fn();

vi.mock("../../global-config", () => ({
  useSdkV2Client: () => ({queryIndexer: mockHookQueryIndexer}),
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

function CoinQueryWrapper({
  client,
  children,
}: {
  client: QueryClient;
  children: React.ReactNode;
}) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function makeBalance(index: number): FaBalance {
  return {
    amount: 1000 + index,
    asset_type: `0x1::coin::Coin${index}`,
    metadata: {
      name: `Coin ${index}`,
      decimals: 8,
      symbol: `C${index}`,
      token_standard: "v2",
    },
  };
}

describe("FEAT-ACCOUNT-002 — fetchAccountNonZeroCoins", () => {
  const addr =
    "0x0000000000000000000000000000000000000000000000000000000000000001";

  it("finishes in a single GraphQL request when account has fewer than 100 non-zero balances", async () => {
    const queryIndexer = vi.fn().mockResolvedValue({
      current_fungible_asset_balances: [makeBalance(0), makeBalance(1)],
    });
    const client = {queryIndexer} as unknown as Pick<
      AptosSdkClient,
      "queryIndexer"
    >;

    const result = await fetchAccountNonZeroCoins(client, addr);
    expect(result).toHaveLength(2);
    expect(queryIndexer).toHaveBeenCalledTimes(1);
    expect(queryIndexer.mock.calls[0][0].query.query).toContain(
      'amount: {_gt: "0"}',
    );
    expect(queryIndexer.mock.calls[0][0].query.variables).toEqual({
      owner_address: addr,
      limit: NON_ZERO_COINS_PAGE_SIZE,
      offset: 0,
    });
  });

  it("paginates sequentially and stops at maxPages cap", async () => {
    const fullPage = Array.from({length: NON_ZERO_COINS_PAGE_SIZE}, (_, i) =>
      makeBalance(i),
    );
    const queryIndexer = vi.fn().mockResolvedValue({
      current_fungible_asset_balances: fullPage,
    });
    const client = {queryIndexer} as unknown as Pick<
      AptosSdkClient,
      "queryIndexer"
    >;

    const result = await fetchAccountNonZeroCoins(client, addr, 2);
    expect(result).toHaveLength(NON_ZERO_COINS_PAGE_SIZE * 2);
    expect(queryIndexer).toHaveBeenCalledTimes(2);
    expect(queryIndexer.mock.calls[1][0].query.variables.offset).toBe(
      NON_ZERO_COINS_PAGE_SIZE,
    );
  });
});

describe("FEAT-ACCOUNT-007 — fetchAllAccountCoins", () => {
  const addr =
    "0x0000000000000000000000000000000000000000000000000000000000000001";

  it("bounds concurrent requests and caps total pages", async () => {
    let active = 0;
    let peakActive = 0;
    const queryIndexer = vi.fn().mockImplementation(async () => {
      active++;
      peakActive = Math.max(peakActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
      return {current_fungible_asset_balances: [makeBalance(0)]};
    });
    const client = {queryIndexer} as unknown as Pick<
      AptosSdkClient,
      "queryIndexer"
    >;

    const result = await fetchAllAccountCoins(client, addr, 10_000, 5, 2);
    expect(queryIndexer).toHaveBeenCalledTimes(5);
    expect(peakActive).toBeLessThanOrEqual(2);
    expect(result).toHaveLength(5);
  });

  it("returns empty array without querying when totalCount is 0", async () => {
    const queryIndexer = vi.fn();
    const client = {queryIndexer} as unknown as Pick<
      AptosSdkClient,
      "queryIndexer"
    >;

    await expect(fetchAllAccountCoins(client, addr, 0)).resolves.toEqual([]);
    expect(queryIndexer).not.toHaveBeenCalled();
  });
});

describe("FEAT-ACCOUNT-002 / FEAT-ACCOUNT-007 — coin query hooks", () => {
  const addr =
    "0x0000000000000000000000000000000000000000000000000000000000000001";

  afterEach(() => {
    cleanup();
    mockHookQueryIndexer.mockReset();
  });

  it("loads non-zero coins via useGetAccountNonZeroCoins", async () => {
    mockHookQueryIndexer.mockResolvedValueOnce({
      current_fungible_asset_balances: [makeBalance(1)],
    });
    const client = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const {result} = renderHook(() => useGetAccountNonZeroCoins(addr), {
      wrapper: ({children}) => (
        <CoinQueryWrapper client={client}>{children}</CoinQueryWrapper>
      ),
    });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(1);
    });
    expect(mockHookQueryIndexer).toHaveBeenCalledTimes(1);
  });

  it("loads count + paginated coins via useGetAllAccountCoins and single page via useGetAccountCoins", async () => {
    mockHookQueryIndexer
      .mockResolvedValueOnce({
        current_fungible_asset_balances_aggregate: {aggregate: {count: 1}},
      })
      .mockResolvedValueOnce({
        current_fungible_asset_balances: [makeBalance(2)],
      });
    const client = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const {result} = renderHook(() => useGetAllAccountCoins(addr), {
      wrapper: ({children}) => (
        <CoinQueryWrapper client={client}>{children}</CoinQueryWrapper>
      ),
    });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(1);
    });

    mockHookQueryIndexer.mockResolvedValueOnce({
      current_fungible_asset_balances: [makeBalance(3)],
    });
    const pageHook = renderHook(() => useGetAccountCoins(addr, 10, 0), {
      wrapper: ({children}) => (
        <CoinQueryWrapper client={client}>{children}</CoinQueryWrapper>
      ),
    });
    await waitFor(() => {
      expect(pageHook.result.current.data).toHaveLength(1);
    });
  });
});
