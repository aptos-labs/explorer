import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";
import {BASE_URL} from "../lib/constants";
import {handleAgentSearchRequest, searchExplorerContent} from "./agentSearch";
import {
  AGENT_SEARCH_ACCEPT_QUERY,
  AGENT_SEARCH_DOCUMENTATION,
  AGENT_SEARCH_INSTRUCTIONS,
  AGENT_SEARCH_METHOD,
  formatAgentSearchFrontMatter,
  getAgentSearchEndpoint,
  getAgentSearchMetaTags,
} from "./agentSearchMeta";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "../..");
const llmsFullText = readFileSync(
  join(repoRoot, "public", "llms-full.txt"),
  "utf8",
);

describe("FEAT-SEO-004 — Search for Agents (/.well-known/search)", () => {
  it("ignores non-search paths", async () => {
    const req = new Request("https://explorer.aptoslabs.com/transactions");
    expect(await handleAgentSearchRequest(req, llmsFullText)).toBeNull();

    const otherWellKnown = new Request(
      "https://explorer.aptoslabs.com/.well-known/agent-card.json",
    );
    expect(
      await handleAgentSearchRequest(otherWellKnown, llmsFullText),
    ).toBeNull();
  });

  it("serves GET /.well-known/search?q=... as text/markdown with Accept-Query and search heading", async () => {
    const req = new Request(
      "https://explorer.aptoslabs.com/.well-known/search?q=validators",
      {headers: {Accept: "text/markdown"}},
    );
    const res = await handleAgentSearchRequest(req, llmsFullText);
    assert(res);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(res.headers.get("Accept-Query")).toBe(AGENT_SEARCH_ACCEPT_QUERY);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Link")).toContain('rel="api-catalog"');
    expect(Number(res.headers.get("X-Markdown-Tokens"))).toBeGreaterThan(0);

    const body = await res.text();
    expect(body.startsWith('# Search results for: "validators"\n')).toBe(true);
    expect(body).toContain("https://explorer.aptoslabs.com/validators");
  });

  it("never returns 406 regardless of Accept header", async () => {
    for (const accept of [
      "text/markdown",
      "text/html",
      "application/json",
      "*/*",
      "",
    ]) {
      const headers: Record<string, string> = accept ? {Accept: accept} : {};
      const req = new Request(
        "https://explorer.aptoslabs.com/.well-known/search?q=analytics",
        {headers},
      );
      const res = await handleAgentSearchRequest(req, llmsFullText);
      assert(res);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe(
        "text/markdown; charset=utf-8",
      );
    }
  });

  it("returns headers with empty body for HEAD requests", async () => {
    const req = new Request(
      "https://explorer.aptoslabs.com/.well-known/search?q=blocks",
      {method: "HEAD"},
    );
    const res = await handleAgentSearchRequest(req, llmsFullText);
    assert(res);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(res.headers.get("Accept-Query")).toBe(AGENT_SEARCH_ACCEPT_QUERY);
    expect(await res.text()).toBe("");
  });

  it("supports HTTP QUERY with text/plain and application/json bodies", async () => {
    const plainReq = new Request(
      "https://explorer.aptoslabs.com/.well-known/search",
      {
        method: "QUERY",
        headers: {"Content-Type": "text/plain"},
        body: "How do I decompile Move bytecode?",
      },
    );
    const plainRes = await handleAgentSearchRequest(plainReq, llmsFullText);
    assert(plainRes);
    expect(plainRes.status).toBe(200);
    expect(plainRes.headers.get("Cache-Control")).toBe("no-store");
    expect(plainRes.headers.get("Accept-Query")).toBe(
      AGENT_SEARCH_ACCEPT_QUERY,
    );
    const plainBody = await plainRes.text();
    expect(
      plainBody.startsWith(
        '# Search results for: "How do I decompile Move bytecode?"\n',
      ),
    ).toBe(true);
    expect(plainBody).toContain("https://explorer.aptoslabs.com/settings");

    const jsonReq = new Request(
      "https://explorer.aptoslabs.com/.well-known/search",
      {
        method: "QUERY",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({q: "AIPs"}),
      },
    );
    const jsonRes = await handleAgentSearchRequest(jsonReq, llmsFullText);
    assert(jsonRes);
    expect(jsonRes.status).toBe(200);
    const jsonBody = await jsonRes.text();
    expect(jsonBody.startsWith('# Search results for: "AIPs"\n')).toBe(true);
    expect(jsonBody).toContain("https://explorer.aptoslabs.com/releases/aips");
  });

  it("returns 400 markdown for missing, empty, invalid JSON, or oversized queries", async () => {
    const missing = await handleAgentSearchRequest(
      new Request("https://explorer.aptoslabs.com/.well-known/search"),
      llmsFullText,
    );
    assert(missing);
    expect(missing.status).toBe(400);
    expect(missing.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(missing.headers.get("Accept-Query")).toBe(AGENT_SEARCH_ACCEPT_QUERY);

    const empty = await handleAgentSearchRequest(
      new Request("https://explorer.aptoslabs.com/.well-known/search?q=%20%20"),
      llmsFullText,
    );
    assert(empty);
    expect(empty.status).toBe(400);

    const badJson = await handleAgentSearchRequest(
      new Request("https://explorer.aptoslabs.com/.well-known/search", {
        method: "QUERY",
        headers: {"Content-Type": "application/json"},
        body: "{not-json",
      }),
      llmsFullText,
    );
    assert(badJson);
    expect(badJson.status).toBe(400);

    const oversized = await handleAgentSearchRequest(
      new Request(
        `https://explorer.aptoslabs.com/.well-known/search?q=${"a".repeat(501)}`,
      ),
      llmsFullText,
    );
    assert(oversized);
    expect(oversized.status).toBe(400);
  });

  it("returns 204 for OPTIONS and 405 markdown for unsupported methods", async () => {
    const optRes = await handleAgentSearchRequest(
      new Request("https://explorer.aptoslabs.com/.well-known/search", {
        method: "OPTIONS",
      }),
      llmsFullText,
    );
    assert(optRes);
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("Allow")).toContain("QUERY");

    const postRes = await handleAgentSearchRequest(
      new Request("https://explorer.aptoslabs.com/.well-known/search?q=aptos", {
        method: "POST",
      }),
      llmsFullText,
    );
    assert(postRes);
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(postRes.headers.get("Allow")).toContain("GET");
  });

  it("detects Aptos on-chain identifiers and routes directly to canonical pages", () => {
    const numHits = searchExplorerContent("123456789", llmsFullText);
    expect(numHits[0]?.path).toBe("/txn/123456789");
    expect(numHits[1]?.path).toBe("/block/123456789");

    const coinHits = searchExplorerContent(
      "0x1::aptos_coin::AptosCoin",
      llmsFullText,
    );
    expect(coinHits[0]?.path).toBe("/coin/0x1::aptos_coin::AptosCoin");
    expect(coinHits[1]?.path).toBe("/account/0x1/modules/code/aptos_coin");

    const frameworkHits = searchExplorerContent("0x1", llmsFullText);
    expect(frameworkHits[0]?.path).toBe("/account/0x1");
    expect(frameworkHits[0]?.title).toContain("Framework");

    const hash = `0x${"ab".repeat(32)}`;
    const hashHits = searchExplorerContent(hash, llmsFullText);
    expect(hashHits.map((h) => h.path)).toEqual(
      expect.arrayContaining([
        `/account/${hash}`,
        `/txn/${hash}`,
        `/object/${hash}`,
        `/fungible_asset/${hash}`,
      ]),
    );

    const ansHits = searchExplorerContent("alice.apt", llmsFullText);
    expect(ansHits[0]?.path).toBe("/account/alice.apt");
  });

  it("indexes known mainnet addresses and hardcoded coins", () => {
    const wormholeHits = searchExplorerContent("Wormhole Bridge", llmsFullText);
    expect(
      wormholeHits.some((h) => h.title.toLowerCase().includes("wormhole")),
    ).toBe(true);

    const usdcHits = searchExplorerContent("Tether USDt", llmsFullText);
    expect(
      usdcHits.some(
        (h) =>
          h.path.startsWith("/fungible_asset/") &&
          h.title.toLowerCase().includes("tether"),
      ),
    ).toBe(true);
  });

  it("returns a helpful 200 markdown fallback for unmatched queries and sanitizes heading characters", async () => {
    const req = new Request(
      "https://explorer.aptoslabs.com/.well-known/search?q=zzzxxyyy%0A%23%20injected%5C%22test%22",
    );
    const res = await handleAgentSearchRequest(req, llmsFullText);
    assert(res);
    expect(res.status).toBe(200);
    const body = await res.text();
    const firstLine = body.split("\n")[0];
    expect(firstLine).toBe(
      '# Search results for: "zzzxxyyy # injected\\\\\\"test\\""',
    );
    expect(body).toContain("https://explorer.aptoslabs.com/?search=");
    expect(body).toContain("https://explorer.aptoslabs.com/llms-full.txt");
  });

  it("advertises agent:* meta tags in __root.tsx and YAML front-matter helper", () => {
    const tags = getAgentSearchMetaTags(BASE_URL);
    expect(tags).toEqual([
      {name: "agent:instructions", content: AGENT_SEARCH_INSTRUCTIONS},
      {
        name: "agent:endpoint",
        content: getAgentSearchEndpoint(BASE_URL),
      },
      {name: "agent:method", content: AGENT_SEARCH_METHOD},
      {name: "agent:documentation", content: AGENT_SEARCH_DOCUMENTATION},
    ]);
    expect(getAgentSearchEndpoint(BASE_URL)).toBe(
      "https://explorer.aptoslabs.com/.well-known/search?q={query}",
    );

    const frontMatter = formatAgentSearchFrontMatter(BASE_URL);
    expect(frontMatter.startsWith("---\nagent:\n")).toBe(true);
    expect(frontMatter).toContain(
      'endpoint: "https://explorer.aptoslabs.com/.well-known/search?q={query}"',
    );
    expect(frontMatter).toContain('method: "GET"');
    expect(frontMatter).toContain(
      'documentation: "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/"',
    );

    const rootSource = readFileSync(
      join(repoRoot, "app", "routes", "__root.tsx"),
      "utf8",
    );
    expect(rootSource).toContain("getAgentSearchMetaTags(BASE_URL)");

    const ssrSource = readFileSync(join(repoRoot, "app", "ssr.tsx"), "utf8");
    const searchIdx = ssrSource.indexOf("handleAgentSearchRequest");
    const mdIdx = ssrSource.indexOf("negotiateMarkdownRequest");
    expect(searchIdx).toBeGreaterThan(-1);
    expect(searchIdx).toBeLessThan(mdIdx);
  });
});
