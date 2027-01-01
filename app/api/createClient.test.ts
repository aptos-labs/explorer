// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from "vitest";
import {getCachedV2Client} from "../global-config/GlobalConfig";
import {isKnownPrunedVersion, resetArchivalEndpointCache} from "./archivalNode";
import {getTransaction} from "./client";
import {clearCachedSearchClients, createAptosClient} from "./createClient";

// Covers FEAT-TXN-014 — AptosConfig disables SDK archivalFallback so fullnode
// 410s seed prunedWatermarkCache directly without a credentialed archive 401.

function makeJsonResponse(
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {"content-type": "application/json", ...headers},
  });
}

describe("H1 — AptosConfig archivalFallback: false", () => {
  afterEach(() => {
    resetArchivalEndpointCache();
    clearCachedSearchClients();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sets archivalFallback: false on createAptosClient and getCachedV2Client", () => {
    const loaderClient = createAptosClient("mainnet", "AG-test-key");
    const globalClient = getCachedV2Client("mainnet");

    expect(loaderClient.config.archivalFallback).toBe(false);
    expect(globalClient.config.archivalFallback).toBe(false);
  });

  it("seeds prunedWatermarkCache on 410 and falls back to archive without a credentialed 401", async () => {
    const fullnode = "https://api.mainnet.aptoslabs.com/v1";
    const archiveUrl = "https://archive.mainnet.aptoslabs.com/v1";
    const txn = {type: "user_transaction", version: "100", hash: "0xabc"};

    const calledUrls: string[] = [];
    const archiveAuthHeaders: Array<string | null> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calledUrls.push(url);
        const headers = new Headers(init?.headers);
        if (url.startsWith(archiveUrl)) {
          const auth = headers.get("authorization");
          archiveAuthHeaders.push(auth);
          // Archive rejects gateway API keys with 401.
          if (auth) {
            return makeJsonResponse(401, {error: "invalid api key"});
          }
          return makeJsonResponse(200, txn);
        }
        if (url.includes("/transactions/by_version/100")) {
          return makeJsonResponse(410, {
            error_code: "version_pruned",
            archival_endpoint: archiveUrl,
            oldest_ledger_version: "5000",
          });
        }
        return makeJsonResponse(404, {error_code: "transaction_not_found"});
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = createAptosClient("mainnet", "AG-test-key");
    // Override the SDK provider so this test never touches real network in Node/jsdom.
    client.config.client.provider = async (requestOptions) => {
      const res = await fetchMock(requestOptions.url, {
        method: requestOptions.method,
        headers: requestOptions.headers as HeadersInit,
      });
      const data = await res.json();
      return {
        status: res.status,
        statusText: res.statusText,
        data,
        headers: Object.fromEntries(res.headers.entries()),
        config: requestOptions,
        request: requestOptions,
      };
    };

    const result = await getTransaction("100", client);

    expect(result).toEqual(txn);
    // Fullnode 410 was hit first, then uncredentialed archive once (no 401).
    expect(calledUrls).toEqual([
      `${fullnode}/transactions/by_version/100`,
      `${archiveUrl}/transactions/by_version/100`,
    ]);
    expect(archiveAuthHeaders).toEqual([null]);
    // 410 seeded the pruned watermark so subsequent pruned versions skip the fullnode.
    expect(isKnownPrunedVersion(fullnode, "100")).toBe(true);
    expect(isKnownPrunedVersion(fullnode, "4999")).toBe(true);
    expect(isKnownPrunedVersion(fullnode, "5000")).toBe(false);
  });
});
