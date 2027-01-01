import {afterEach, describe, expect, it, vi} from "vitest";
import {
  defaultArchiveNodeUrl,
  fallbackArchiveNodeUrl,
  fetchAccountTransactionsFromArchival,
  fetchBlockFromArchival,
  fetchTransactionFromArchival,
  hasFreshPrunedWatermark,
  headersFromAptosClient,
  isKnownPrunedVersion,
  parseArchivalEndpoint,
  resetArchivalEndpointCache,
  resolveArchivalEndpoint,
  seedArchivalInfoFromError,
  seedPrunedWatermarkFromLedgerInfo,
  transactionHashExists,
} from "./archivalNode";

// Covers FEAT-SEARCH-002 / FEAT-TXN-014 — pruned txn hashes are confirmed
// against the archive node without API credentials; last-resort reads derive
// `archive.*` from Aptos Labs `api.*` hosts when the node does not advertise
// `archival_endpoint`.

function host(url: string): string {
  return new URL(url).hostname;
}

function jsonResponse(status: number, body: unknown, headerInit?: HeadersInit) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headerInit),
    json: async () => body,
    text: async () => JSON.stringify(body),
    body: {cancel: vi.fn()} as unknown as ReadableStream,
  };
}

describe("defaultArchiveNodeUrl", () => {
  it("maps Aptos Labs api.* hosts to archive.*", () => {
    expect(defaultArchiveNodeUrl("https://api.mainnet.aptoslabs.com/v1")).toBe(
      "https://archive.mainnet.aptoslabs.com/v1",
    );
    expect(
      defaultArchiveNodeUrl("https://api.testnet.staging.aptoslabs.com/v1/"),
    ).toBe("https://archive.testnet.staging.aptoslabs.com/v1");
  });

  it("does not rewrite localhost or already-archive hosts", () => {
    expect(defaultArchiveNodeUrl("http://127.0.0.1:8080/v1")).toBeUndefined();
    expect(
      defaultArchiveNodeUrl("https://archive.mainnet.aptoslabs.com/v1"),
    ).toBeUndefined();
  });
});

describe("fallbackArchiveNodeUrl", () => {
  it("prefers the derived host over the network default", () => {
    expect(
      fallbackArchiveNodeUrl(
        "https://api.testnet.staging.aptoslabs.com/v1",
        "testnet",
      ),
    ).toBe("https://archive.testnet.staging.aptoslabs.com/v1");
  });

  it("uses the network default when the fullnode host cannot be rewritten", () => {
    expect(fallbackArchiveNodeUrl("http://127.0.0.1:8080/v1", "mainnet")).toBe(
      "https://archive.mainnet.aptoslabs.com/v1",
    );
    expect(fallbackArchiveNodeUrl(undefined, "testnet")).toBe(
      "https://archive.testnet.aptoslabs.com/v1",
    );
  });
});

describe("parseArchivalEndpoint", () => {
  it("reads archival_endpoint from a 410 JSON body", () => {
    expect(
      parseArchivalEndpoint({
        error_code: "version_pruned",
        archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
      }),
    ).toBe("https://archive.mainnet.aptoslabs.com/v1");
  });

  it("rejects non-https archival URLs when the origin is https", () => {
    expect(
      parseArchivalEndpoint(
        {archival_endpoint: "http://archive.example/v1"},
        "https://api.mainnet.aptoslabs.com/v1",
      ),
    ).toBeUndefined();
  });

  it("returns undefined when no endpoint is advertised", () => {
    expect(
      parseArchivalEndpoint({error_code: "version_pruned"}),
    ).toBeUndefined();
    expect(parseArchivalEndpoint(null)).toBeUndefined();
  });
});

describe("resolveArchivalEndpoint", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("discovers the archival URL from a pruned version-0 probe", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      jsonResponse(410, {
        error_code: "version_pruned",
        archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const endpoint = await resolveArchivalEndpoint(
      "https://api.mainnet.aptoslabs.com/v1",
    );
    expect(endpoint).toBe("https://archive.mainnet.aptoslabs.com/v1");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://api.mainnet.aptoslabs.com/v1/transactions/by_version/0",
    );
  });

  it("falls back to the x-aptos-archival-endpoint response header", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        410,
        {error_code: "version_pruned"},
        {
          "x-aptos-archival-endpoint":
            "https://archive.mainnet.aptoslabs.com/v1",
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1"),
    ).resolves.toBe("https://archive.mainnet.aptoslabs.com/v1");
  });

  it("caches a miss when version 0 is still on the node", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, {version: "0"}));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1"),
    ).resolves.toBeNull();
    await expect(
      resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1"),
    ).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("derives the Aptos Labs archive host when 410 has no archival_endpoint", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(410, {error_code: "version_pruned"}),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1"),
    ).resolves.toBe("https://archive.mainnet.aptoslabs.com/v1");
  });

  it("uses the network archive default when the probe fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );

    await expect(
      resolveArchivalEndpoint(
        "http://127.0.0.1:8080/v1",
        undefined,
        undefined,
        "mainnet",
      ),
    ).resolves.toBe("https://archive.mainnet.aptoslabs.com/v1");
  });
});

describe("transactionHashExists", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns true when the fullnode has the hash and forwards credentials there", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(host(String(input))).toBe("api.mainnet.aptoslabs.com");
        const headers = new Headers(init?.headers);
        expect(headers.get("Authorization")).toBe("Bearer secret");
        return jsonResponse(200, {hash: "0xabc"});
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      transactionHashExists("https://api.mainnet.aptoslabs.com/v1", "0xabc", {
        Authorization: "Bearer secret",
      }),
    ).resolves.toBe(true);
  });

  it("retries pruned hashes against archival without forwarding credentials", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (host(url) === "archive.mainnet.aptoslabs.com") {
          expect(headers.get("Authorization")).toBeNull();
          return jsonResponse(200, {hash: "0xdead"});
        }
        expect(host(url)).toBe("api.mainnet.aptoslabs.com");
        expect(headers.get("Authorization")).toBe("Bearer secret");
        if (url.endsWith("/transactions/by_version/0")) {
          return jsonResponse(410, {
            archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
          });
        }
        return jsonResponse(404, {error_code: "transaction_not_found"});
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      transactionHashExists("https://api.mainnet.aptoslabs.com/v1", "0xdead", {
        Authorization: "Bearer secret",
      }),
    ).resolves.toBe(true);
  });

  it("returns false when neither the node nor archival has the hash", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/transactions/by_version/0")) {
        return jsonResponse(410, {
          archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
        });
      }
      return jsonResponse(404, {error_code: "transaction_not_found"});
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      transactionHashExists(
        "https://api.mainnet.aptoslabs.com/v1",
        "0xmissing",
      ),
    ).resolves.toBe(false);
  });
});

describe("fetchTransactionFromArchival", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads a pruned version from archival without credentials", async () => {
    const txn = {type: "user_transaction", version: "1", hash: "0xdead"};
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (host(url) === "archive.mainnet.aptoslabs.com") {
          expect(new Headers(init?.headers).get("Authorization")).toBeNull();
          expect(new URL(url).pathname).toBe("/v1/transactions/by_version/1");
          return jsonResponse(200, txn);
        }
        return jsonResponse(410, {
          archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchTransactionFromArchival(
        "https://api.mainnet.aptoslabs.com/v1",
        "1",
        {Authorization: "Bearer secret"},
      ),
    ).resolves.toEqual(txn);
  });
});

describe("fetchBlockFromArchival", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads a pruned block by height without credentials", async () => {
    const block = {block_height: "1", first_version: "0", last_version: "1"};
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (host(url) === "archive.mainnet.aptoslabs.com") {
          expect(new Headers(init?.headers).get("Authorization")).toBeNull();
          expect(new URL(url).pathname).toBe("/v1/blocks/by_height/1");
          expect(new URL(url).searchParams.get("with_transactions")).toBe(
            "true",
          );
          return jsonResponse(200, block);
        }
        return jsonResponse(410, {
          archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchBlockFromArchival(
        "https://api.mainnet.aptoslabs.com/v1",
        {height: 1, withTransactions: true},
        {Authorization: "Bearer secret"},
      ),
    ).resolves.toEqual(block);
  });
});

describe("headersFromAptosClient", () => {
  it("builds Authorization Bearer header from API_KEY or AUTH_TOKEN", () => {
    expect(
      headersFromAptosClient({
        config: {clientConfig: {API_KEY: "AG-test-key"}},
      }),
    ).toEqual({Authorization: "Bearer AG-test-key"});

    expect(
      headersFromAptosClient({
        config: {clientConfig: {AUTH_TOKEN: "tok-123"}},
      }),
    ).toEqual({Authorization: "Bearer tok-123"});
  });

  it("preserves explicit Authorization header over API_KEY", () => {
    expect(
      headersFromAptosClient({
        config: {
          clientConfig: {
            HEADERS: {Authorization: "Bearer explicit", "X-Custom": 42},
            API_KEY: "AG-ignored",
          },
        },
      }),
    ).toEqual({Authorization: "Bearer explicit", "X-Custom": "42"});
  });
});

describe("resolveArchivalEndpoint deduplication & pruned watermark", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("deduplicates concurrent version-0 probes for the same fullnode", async () => {
    let resolveProbe!: (res: ReturnType<typeof jsonResponse>) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
          resolveProbe = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const p1 = resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1");
    const p2 = resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1");
    const p3 = resolveArchivalEndpoint("https://api.mainnet.aptoslabs.com/v1");

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveProbe(
      jsonResponse(
        410,
        {error_code: "version_pruned"},
        {"x-aptos-ledger-oldest-version": "5000"},
      ),
    );

    const results = await Promise.all([p1, p2, p3]);
    expect(results).toEqual([
      "https://archive.mainnet.aptoslabs.com/v1",
      "https://archive.mainnet.aptoslabs.com/v1",
      "https://archive.mainnet.aptoslabs.com/v1",
    ]);
    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "4999"),
    ).toBe(true);
    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "5000"),
    ).toBe(false);
  });

  it("allows one caller to abort without cancelling the shared probe for peers", async () => {
    let resolveProbe!: (res: ReturnType<typeof jsonResponse>) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
          resolveProbe = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const abortedCaller = resolveArchivalEndpoint(
      "https://api.mainnet.aptoslabs.com/v1",
      undefined,
      controller.signal,
    );
    const healthyCaller = resolveArchivalEndpoint(
      "https://api.mainnet.aptoslabs.com/v1",
    );

    controller.abort();
    await expect(abortedCaller).resolves.toBeUndefined();

    resolveProbe(
      jsonResponse(410, {
        archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
      }),
    );
    await expect(healthyCaller).resolves.toBe(
      "https://archive.mainnet.aptoslabs.com/v1",
    );
  });

  it("seeds endpoint and pruned watermark directly from a 410 error", () => {
    seedArchivalInfoFromError("https://api.mainnet.aptoslabs.com/v1", "1200", {
      status: 410,
      data: {
        error_code: "version_pruned",
        archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
        oldest_ledger_version: "2000",
      },
    });

    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "1999"),
    ).toBe(true);
    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "2000"),
    ).toBe(false);
    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "0xdead"),
    ).toBe(false);

    // Non-decreasing watermark keeps higher bound and handles invalid inputs
    seedArchivalInfoFromError("https://api.mainnet.aptoslabs.com/v1", "500", {
      status: 410,
      data: {oldest_ledger_version: 1000},
    });
    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "1999"),
    ).toBe(true);
    seedArchivalInfoFromError(undefined, "100", null);
    expect(isKnownPrunedVersion(undefined, "100")).toBe(false);

    // Watermark expires cleanly after TTL
    const nowSpy = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.now() + 6 * 60 * 1000);
    expect(
      isKnownPrunedVersion("https://api.mainnet.aptoslabs.com/v1", "100"),
    ).toBe(false);
    nowSpy.mockRestore();
  });

  it("handles already-aborted signal and fetch failure gracefully", async () => {
    const controller = new AbortController();
    controller.abort();

    const fetchMock = vi.fn(async () =>
      jsonResponse(410, {
        archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      resolveArchivalEndpoint(
        "https://api.mainnet.aptoslabs.com/v1",
        undefined,
        controller.signal,
      ),
    ).resolves.toBeUndefined();

    // Pre-aborted signal on direct archive fetch returns null without throwing
    resetArchivalEndpointCache();
    seedArchivalInfoFromError("https://api.mainnet.aptoslabs.com/v1", "10", {
      status: 410,
      data: {archival_endpoint: "https://archive.mainnet.aptoslabs.com/v1"},
    });
    await expect(
      fetchTransactionFromArchival(
        "https://api.mainnet.aptoslabs.com/v1",
        "10",
        undefined,
        controller.signal,
      ),
    ).resolves.toBeNull();
  });

  it("seeds pruned watermark and archive endpoint from ledger info oldest_ledger_version", () => {
    const fullnode = "https://api.mainnet.aptoslabs.com/v1";
    expect(hasFreshPrunedWatermark(fullnode)).toBe(false);

    seedPrunedWatermarkFromLedgerInfo(fullnode, "8587296127", "mainnet");
    expect(hasFreshPrunedWatermark(fullnode)).toBe(true);
    expect(isKnownPrunedVersion(fullnode, "8587296126")).toBe(true);
    expect(isKnownPrunedVersion(fullnode, "8587296127")).toBe(false);
  });

  it("treats oldest_ledger_version 0 as non-pruning", () => {
    const fullnode = "https://api.devnet.aptoslabs.com/v1";
    seedPrunedWatermarkFromLedgerInfo(fullnode, "0", "devnet");
    expect(hasFreshPrunedWatermark(fullnode)).toBe(false);
    expect(isKnownPrunedVersion(fullnode, "0")).toBe(false);
  });

  it("fetches pruned account transactions from archival without forwarding credentials", async () => {
    const fullnode = "https://api.mainnet.aptoslabs.com/v1";
    seedPrunedWatermarkFromLedgerInfo(fullnode, "8591353514", "mainnet");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(200, [{version: "7681974096", sequence_number: "2531"}]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const txns = await fetchAccountTransactionsFromArchival(
      fullnode,
      "0xc67545d6f3d36ed01efc9b28cbfd0c1ae326d5d262dd077a29539bcee0edce9e",
      {start: 2531, limit: 1},
      {Authorization: "Bearer secret"},
      undefined,
      "mainnet",
    );

    expect(txns).toEqual([{version: "7681974096", sequence_number: "2531"}]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(
      "https://archive.mainnet.aptoslabs.com/v1/accounts/0xc67545d6f3d36ed01efc9b28cbfd0c1ae326d5d262dd077a29539bcee0edce9e/transactions?start=2531&limit=1",
    );
    expect(init?.credentials).toBe("omit");
    expect(init?.headers).toBeUndefined();
  });
});
