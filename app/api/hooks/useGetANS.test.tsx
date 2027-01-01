// @vitest-environment jsdom
// Covers FEAT-SEARCH-002 — ANS reverse lookup deduplication & lightweight fallback
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, renderHook, waitFor} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {NameType} from "../../components/TitleHashButton";
import {resetAnsLookupInFlight, useGetNameFromAddress} from "./useGetANS";

const mockGetPrimaryName = vi.fn();
const mockGetAccountNames = vi.fn();
const mockQueryIndexer = vi.fn();

vi.mock("../../global-config", () => ({
  useNetworkName: () => "mainnet",
  getCachedV2Client: () => ({
    getPrimaryName: mockGetPrimaryName,
    getAccountNames: mockGetAccountNames,
    queryIndexer: mockQueryIndexer,
  }),
}));

vi.mock("../../constants", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../constants")>();
  return {
    ...actual,
    getKnownAddresses: () => ({}),
    getScamAddresses: () => ({}),
  };
});

function TestQueryWrapper({
  client,
  children,
}: {
  client: QueryClient;
  children: React.ReactNode;
}) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {queries: {retry: false}},
  });
}

describe("useGetNameFromAddress ANS fallback & deduplication", () => {
  const addr =
    "0x1111111111111111111111111111111111111111111111111111111111111111";

  afterEach(() => {
    cleanup();
    resetAnsLookupInFlight();
    window.localStorage.clear();
    mockGetPrimaryName.mockReset();
    mockGetAccountNames.mockReset();
    mockQueryIndexer.mockReset();
  });

  it("uses lightweight limit-1 GraphQL fallback instead of client.getAccountNames", async () => {
    mockGetPrimaryName.mockResolvedValue(null);
    mockQueryIndexer.mockResolvedValue({
      current_aptos_names: [{domain: "alice", subdomain: "pay"}],
    });

    const client = makeQueryClient();
    const {result} = renderHook(
      () => useGetNameFromAddress(addr, false, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={client}>{children}</TestQueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(result.current).toBe("pay.alice.apt");
    });

    expect(mockGetAccountNames).not.toHaveBeenCalled();
    expect(mockQueryIndexer).toHaveBeenCalledTimes(1);
    expect(mockQueryIndexer.mock.calls[0][0].query.query).toContain("limit: 1");
    expect(mockQueryIndexer.mock.calls[0][0].query.query).not.toContain(
      "current_aptos_names_aggregate",
    );
  });

  it("deduplicates concurrent lookups for the same address across separate query keys", async () => {
    let resolvePrimary!: (name: string | null) => void;
    mockGetPrimaryName.mockImplementation(
      () =>
        new Promise<string | null>((resolve) => {
          resolvePrimary = resolve;
        }),
    );

    const client1 = makeQueryClient();
    const client2 = makeQueryClient();

    const first = renderHook(
      () => useGetNameFromAddress(addr, false, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={client1}>{children}</TestQueryWrapper>
        ),
      },
    );
    const second = renderHook(
      () => useGetNameFromAddress(addr, false, false, NameType.ANY),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={client2}>{children}</TestQueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(mockGetPrimaryName).toHaveBeenCalledTimes(1);
    });

    resolvePrimary("greg");

    await waitFor(() => {
      expect(first.result.current).toBe("greg.apt");
      expect(second.result.current).toBe("greg.apt");
    });
    expect(mockGetPrimaryName).toHaveBeenCalledTimes(1);
    expect(mockQueryIndexer).not.toHaveBeenCalled();
  });
});
