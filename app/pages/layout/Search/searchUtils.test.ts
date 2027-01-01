import {QueryClient} from "@tanstack/react-query";
import {afterEach, describe, expect, it, vi} from "vitest";
import {resetArchivalEndpointCache} from "../../../api/archivalNode";
import {
  createFallbackAddressResult,
  groupSearchResults,
  handleAddress,
  handleTransaction,
} from "./searchUtils";

describe("createFallbackAddressResult", () => {
  it("returns an address result for valid inputs", () => {
    const result = createFallbackAddressResult("0x1");
    expect(result).toEqual(
      expect.objectContaining({
        label:
          "Address 0x0000000000000000000000000000000000000000000000000000000000000001",
        to: "/account/0x0000000000000000000000000000000000000000000000000000000000000001",
        identiconKey:
          "0x0000000000000000000000000000000000000000000000000000000000000001",
        type: "address",
      }),
    );
  });

  it("returns null for invalid inputs", () => {
    expect(createFallbackAddressResult("not-an-address")).toBeNull();
  });
});

describe("FEAT-SEARCH-002 — handleTransaction", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns a transaction result when archival confirms a pruned hash", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.hostname === "archive.mainnet.aptoslabs.com") {
          expect(new Headers(init?.headers).get("Authorization")).toBeNull();
          return {
            ok: true,
            status: 200,
            headers: new Headers(),
            json: async () => ({hash: "0xdead"}),
            body: {cancel: vi.fn()} as unknown as ReadableStream,
          };
        }
        return {
          ok: false,
          status: url.pathname.endsWith("/by_version/0") ? 410 : 404,
          headers: new Headers(),
          json: async () => ({
            archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
          }),
          body: {cancel: vi.fn()} as unknown as ReadableStream,
        };
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = {
      config: {
        fullnode: "https://api.mainnet.aptoslabs.com/v1",
        clientConfig: {HEADERS: {Authorization: "Bearer secret"}},
      },
    };

    await expect(handleTransaction("0xdead", client as never)).resolves.toEqual(
      expect.objectContaining({
        label: "Transaction 0xdead",
        to: "/txn/0xdead",
        type: "transaction",
      }),
    );
  });
});

describe("FEAT-SEARCH-003 — groupSearchResults address merge", () => {
  it("merges account, object, and address rows into one Addresses group", () => {
    const grouped = groupSearchResults([
      {label: "Account 0xabc", to: "/object/0xabc", type: "account"},
      {label: "Object 0xabc", to: "/object/0xabc", type: "object"},
      {label: "Address 0xabc", to: "/object/0xabc", type: "address"},
    ]);

    const headers = grouped.filter((result) => result.isGroupHeader);
    expect(headers).toHaveLength(1);
    expect(headers[0]?.labelKey).toBe("search.group.address");
    // Rows keep their own destinations and type chips.
    expect(grouped.filter((result) => !result.isGroupHeader)).toHaveLength(3);
  });

  it("keeps assets, transactions, and blocks as separate groups", () => {
    const grouped = groupSearchResults([
      {label: "Coin USDC", to: "/coin/0x1", type: "coin"},
      {
        label: "Fungible Asset 0xfee",
        to: "/fungible_asset/0xfee",
        type: "fungible-asset",
      },
      {label: "Transaction 0xdead", to: "/txn/0xdead", type: "transaction"},
      {label: "Block 123", to: "/block/123", type: "block"},
      {label: "Account 0xabc", to: "/object/0xabc", type: "account"},
    ]);

    const headerKeys = grouped
      .filter((result) => result.isGroupHeader)
      .map((result) => result.labelKey);
    expect(headerKeys).toEqual([
      "search.group.asset",
      "search.group.address",
      "search.group.transaction",
      "search.group.block",
    ]);
  });

  it("returns input unchanged for an empty list", () => {
    expect(groupSearchResults([])).toEqual([]);
  });
});

describe("FEAT-SEARCH-002 — handleAddress cache population and abort", () => {
  it("populates React Query cache for account, FA metadata, and ObjectCore hits", async () => {
    const queryClient = new QueryClient();
    const addr =
      "0x000000000000000000000000000000000000000000000000000000000000000a";
    const networkValue = "https://api.mainnet.aptoslabs.com/v1";

    const getAccountInfo = vi.fn().mockResolvedValue({
      sequence_number: "0",
      authentication_key: addr,
    });
    const getAccountResource = vi
      .fn()
      .mockImplementation(({resourceType}: {resourceType: string}) => {
        if (resourceType === "0x1::fungible_asset::Metadata") {
          return Promise.resolve({name: "Aptos Coin", symbol: "APT"});
        }
        return Promise.resolve({owner: "0x1"});
      });

    const sdkV2Client = {
      getAccountInfo,
      getAccountResource,
    };

    const results = await handleAddress(
      "0xa",
      sdkV2Client as never,
      queryClient,
      networkValue,
    );

    expect(results.map((r) => r.type)).toEqual([
      "account",
      "fungible-asset",
      "object",
    ]);
    expect(
      queryClient.getQueryData(["account", {address: addr}, networkValue]),
    ).toEqual({
      sequence_number: "0",
      authentication_key: addr,
    });
    expect(
      queryClient.getQueryData([
        "accountResource",
        {
          address: addr,
          resourceType: "0x1::fungible_asset::Metadata",
          ledgerVersion: undefined,
        },
        networkValue,
      ]),
    ).toBeDefined();

    // Second call reuses the populated React Query cache with zero new RPC calls
    const cachedResults = await handleAddress(
      "0xa",
      sdkV2Client as never,
      queryClient,
      networkValue,
    );
    expect(cachedResults.map((r) => r.type)).toEqual([
      "account",
      "fungible-asset",
      "object",
    ]);
    expect(getAccountInfo).toHaveBeenCalledTimes(1);
    expect(getAccountResource).toHaveBeenCalledTimes(2);
  });

  it("returns empty immediately when signal is already aborted", async () => {
    const queryClient = new QueryClient();
    const ac = new AbortController();
    ac.abort();
    const getAccountInfo = vi.fn();
    const sdkV2Client = {getAccountInfo, getAccountResource: vi.fn()};

    const results = await handleAddress(
      "0x1",
      sdkV2Client as never,
      queryClient,
      "https://api.mainnet.aptoslabs.com/v1",
      ac.signal,
    );

    expect(results).toEqual([]);
    expect(getAccountInfo).not.toHaveBeenCalled();
  });
});
