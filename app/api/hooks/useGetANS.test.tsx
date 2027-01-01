// @vitest-environment jsdom
// Covers FEAT-SEARCH-002 — ANS reverse lookup deduplication & lightweight fallback
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, renderHook, waitFor} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {NameType} from "../../components/TitleHashButton";
import {
  resetAnsLookupInFlight,
  useGetAddressFromName,
  useGetNameFromAddress,
} from "./useGetANS";

const mockGetPrimaryName = vi.fn();
const mockGetAccountNames = vi.fn();
const mockGetName = vi.fn();
const mockQueryIndexer = vi.fn();

vi.mock("../../global-config", () => ({
  useNetworkName: () => "mainnet",
  getCachedV2Client: () => ({
    getPrimaryName: mockGetPrimaryName,
    getAccountNames: mockGetAccountNames,
    getName: mockGetName,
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

describe("useGetNameFromAddress batched ANS lookup, caching & deduplication", () => {
  const addr1 =
    "0x1111111111111111111111111111111111111111111111111111111111111111";
  const addr2 =
    "0x2222222222222222222222222222222222222222222222222222222222222222";
  const addr3 =
    "0x3333333333333333333333333333333333333333333333333333333333333333";

  afterEach(() => {
    cleanup();
    resetAnsLookupInFlight();
    window.localStorage.clear();
    mockGetPrimaryName.mockReset();
    mockGetAccountNames.mockReset();
    mockQueryIndexer.mockReset();
  });

  it("batches multiple concurrent addresses into a single GraphQL query and prefers primary over owned", async () => {
    mockQueryIndexer.mockResolvedValueOnce({
      primary: [{domain: "greg", subdomain: "", registered_address: addr1}],
      owned: [
        {domain: "other", subdomain: "", owner_address: addr1},
        {domain: "alice", subdomain: "pay", owner_address: addr2},
      ],
    });

    const client = makeQueryClient();
    const {result} = renderHook(
      () => ({
        first: useGetNameFromAddress(addr1, false, false, NameType.ANS),
        second: useGetNameFromAddress(addr2, false, false, NameType.ANS),
        third: useGetNameFromAddress(addr3, false, false, NameType.ANS),
      }),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={client}>{children}</TestQueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(result.current.first).toBe("greg.apt");
      expect(result.current.second).toBe("pay.alice.apt");
    });

    expect(result.current.third).toBeUndefined();
    expect(mockGetPrimaryName).not.toHaveBeenCalled();
    expect(mockGetAccountNames).not.toHaveBeenCalled();
    expect(mockQueryIndexer).toHaveBeenCalledTimes(1);
    const gqlQuery = mockQueryIndexer.mock.calls[0][0].query.query as string;
    expect(gqlQuery).toContain("BatchAnsNames");
    expect(gqlQuery).toContain("distinct_on: [registered_address]");
    expect(gqlQuery).toContain("distinct_on: [owner_address]");
    expect(gqlQuery).not.toContain("current_aptos_names_aggregate");
  });

  it("deduplicates concurrent lookups for the same address across separate query keys", async () => {
    let resolveIndexer!: (data: {
      primary?: Array<{
        domain: string;
        subdomain?: string;
        registered_address: string;
      }>;
      owned?: Array<{
        domain: string;
        subdomain?: string;
        owner_address: string;
      }>;
    }) => void;
    mockQueryIndexer.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveIndexer = resolve;
        }),
    );

    const client1 = makeQueryClient();
    const client2 = makeQueryClient();

    const first = renderHook(
      () => useGetNameFromAddress(addr1, false, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={client1}>{children}</TestQueryWrapper>
        ),
      },
    );
    const second = renderHook(
      () => useGetNameFromAddress(addr1, false, false, NameType.ANY),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={client2}>{children}</TestQueryWrapper>
        ),
      },
    );

    await waitFor(() => {
      expect(mockQueryIndexer).toHaveBeenCalledTimes(1);
    });

    resolveIndexer({
      primary: [{domain: "greg", subdomain: "", registered_address: addr1}],
      owned: [],
    });

    await waitFor(() => {
      expect(first.result.current).toBe("greg.apt");
      expect(second.result.current).toBe("greg.apt");
    });
    expect(mockQueryIndexer).toHaveBeenCalledTimes(1);
    expect(mockGetPrimaryName).not.toHaveBeenCalled();
  });

  it("restricts validators to primary names, caches misses negatively, and falls back to getPrimaryName on single-address indexer error", async () => {
    mockQueryIndexer.mockResolvedValueOnce({
      primary: [],
      owned: [{domain: "ownedonly", subdomain: "", owner_address: addr1}],
    });
    const valClient = makeQueryClient();
    const valHook = renderHook(
      () => useGetNameFromAddress(addr1, false, true, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={valClient}>{children}</TestQueryWrapper>
        ),
      },
    );
    await waitFor(() => {
      expect(mockQueryIndexer).toHaveBeenCalledTimes(1);
    });
    expect(valHook.result.current).toBeUndefined();

    // Subsequent lookup for the same validator miss hits negative cache (0 extra requests)
    const valClient2 = makeQueryClient();
    renderHook(() => useGetNameFromAddress(addr1, false, true, NameType.ANS), {
      wrapper: ({children}) => (
        <TestQueryWrapper client={valClient2}>{children}</TestQueryWrapper>
      ),
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockQueryIndexer).toHaveBeenCalledTimes(1);

    // Caching primary name when shouldCache=true
    mockQueryIndexer.mockResolvedValueOnce({
      primary: [
        {domain: "cachedname", subdomain: "", registered_address: addr2},
      ],
      owned: [],
    });
    const cacheClient = makeQueryClient();
    const cachedHook = renderHook(
      () => useGetNameFromAddress(addr2, true, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={cacheClient}>{children}</TestQueryWrapper>
        ),
      },
    );
    await waitFor(() => {
      expect(cachedHook.result.current).toBe("cachedname.apt");
    });

    // Single-address indexer failure falls back to getPrimaryName
    mockQueryIndexer.mockRejectedValueOnce(new Error("indexer unavailable"));
    mockGetPrimaryName.mockResolvedValueOnce("fallbackname");
    const fallbackClient = makeQueryClient();
    const fallbackHook = renderHook(
      () => useGetNameFromAddress(addr3, false, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={fallbackClient}>
            {children}
          </TestQueryWrapper>
        ),
      },
    );
    await waitFor(() => {
      expect(fallbackHook.result.current).toBe("fallbackname.apt");
    });
    expect(mockGetPrimaryName).toHaveBeenCalledTimes(1);

    // Rate-limit (429) on indexer must NOT fall back to getPrimaryName
    // and must NOT negative-cache null in localStorage or memory
    resetAnsLookupInFlight();
    window.localStorage.clear();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockQueryIndexer.mockRejectedValueOnce({status: 429});
    const rlClient = makeQueryClient();
    const rlHook = renderHook(
      () => useGetNameFromAddress(addr3, false, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={rlClient}>{children}</TestQueryWrapper>
        ),
      },
    );
    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalled();
    });
    expect(mockGetPrimaryName).toHaveBeenCalledTimes(1);
    expect(rlHook.result.current).toBeUndefined();
    expect(window.localStorage.getItem(`mainnet:${addr3}:name`)).toBeNull();

    // Subsequent lookup after 429 succeeds because 429 was not negative-cached
    mockQueryIndexer.mockResolvedValueOnce({
      primary: [
        {domain: "recovered", subdomain: "", registered_address: addr3},
      ],
      owned: [],
    });
    const retryClient = makeQueryClient();
    const retryHook = renderHook(
      () => useGetNameFromAddress(addr3, true, false, NameType.ANS),
      {
        wrapper: ({children}) => (
          <TestQueryWrapper client={retryClient}>{children}</TestQueryWrapper>
        ),
      },
    );
    await waitFor(() => {
      expect(retryHook.result.current).toBe("recovered.apt");
    });
    // Positive cache key is namespaced by networkName
    expect(
      window.localStorage.getItem(`mainnet:${addr3}:name`) ??
        window.localStorage.getItem(
          `aptos_explorer_cache_mainnet:${addr3}:name`,
        ),
    ).toBeTruthy();
    expect(window.localStorage.getItem(`${addr3}:name`)).toBeNull();
    expect(
      window.localStorage.getItem(`aptos_explorer_cache_${addr3}:name`),
    ).toBeNull();
    errorSpy.mockRestore();
  });

  it("resolves .apt names to standardized addresses and disables queries for non-.apt inputs", async () => {
    mockGetName.mockResolvedValueOnce({registered_address: "0x1"});
    const client = makeQueryClient();
    const {result} = renderHook(() => useGetAddressFromName("Alice.apt"), {
      wrapper: ({children}) => (
        <TestQueryWrapper client={client}>{children}</TestQueryWrapper>
      ),
    });

    await waitFor(() => {
      expect(result.current.data).toBe(
        "0x0000000000000000000000000000000000000000000000000000000000000001",
      );
    });
    expect(mockGetName).toHaveBeenCalledTimes(1);

    const nonApt = renderHook(() => useGetAddressFromName("notanans"), {
      wrapper: ({children}) => (
        <TestQueryWrapper client={client}>{children}</TestQueryWrapper>
      ),
    });
    expect(nonApt.result.current.fetchStatus).toBe("idle");
    expect(nonApt.result.current.data).toBeUndefined();

    const empty = renderHook(() => useGetAddressFromName(""), {
      wrapper: ({children}) => (
        <TestQueryWrapper client={client}>{children}</TestQueryWrapper>
      ),
    });
    expect(empty.result.current.fetchStatus).toBe("idle");
    expect(empty.result.current.data).toBeUndefined();
    expect(mockGetName).toHaveBeenCalledTimes(1);
  });
});
