import {mainnetHardCodedCoins} from "../data/mainnet/assets";
import {mainnetKnownAddressBranding} from "../data/mainnet/knownAddressBranding";
import {mainnetKnownAddresses} from "../data/mainnet/knownAddresses";
import {
  DISCOVERY_LINK_HEADER,
  getRequestOrigin,
  getRequestPathname,
} from "./agentDiscoveryHeaders";
import {AGENT_SEARCH_ACCEPT_QUERY, AGENT_SEARCH_PATH} from "./agentSearchMeta";

const ALLOWED_METHODS = "GET, HEAD, QUERY, OPTIONS";
const MAX_QUERY_LENGTH = 500;
const MAX_QUERY_BODY_BYTES = 4096;
const MAX_RESULTS = 10;
const MAX_EXCERPT_LENGTH = 560;

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "does",
  "for",
  "from",
  "how",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "show",
  "that",
  "the",
  "this",
  "to",
  "what",
  "where",
  "which",
  "who",
  "with",
]);

interface IndexedDocument {
  id: string;
  title: string;
  path: string;
  excerpt: string;
  titleLower: string;
  pathLower: string;
  bodyLower: string;
  titleTokens: Set<string>;
  bodyTokens: Set<string>;
  boost: number;
}

export interface AgentSearchHit {
  title: string;
  path: string;
  excerpt: string;
  score: number;
}

interface CorePageSpec {
  title: string;
  path: string;
  keywords: string[];
  excerpt: string;
}

const CORE_SITE_PAGES: readonly CorePageSpec[] = [
  {
    title: "Aptos Explorer Home & Universal Search",
    path: "/",
    keywords: [
      "home",
      "explorer",
      "search",
      "aptos",
      "blockchain",
      "mainnet",
      "testnet",
      "devnet",
      "overview",
    ],
    excerpt:
      "Official Aptos blockchain explorer. Use `/?search={query}` to auto-detect any opaque on-chain identifier (address, transaction version/hash, block height, ANS `.apt` name, or Move coin type).",
  },
  {
    title: "Recent Transactions",
    path: "/transactions",
    keywords: [
      "transactions",
      "txn",
      "tx",
      "user",
      "entry function",
      "filter",
      "fn_addr",
      "fn_module",
      "fn_name",
      "payments",
      "events",
      "payload",
      "gas",
      "trace",
    ],
    excerpt:
      "Paginated list of recent Aptos transactions. Filter user transactions by entry function with `?type=user&fn_addr={address}&fn_module={module}&fn_name={function}`. Individual transactions live at `/txn/{version}` or `/txn/{hash}` with tabs `overview`, `payments`, `events`, `payload`, `modules`, `changes`, `balanceChange`, and `trace`.",
  },
  {
    title: "Recent Blocks",
    path: "/blocks",
    keywords: ["blocks", "block", "height", "proposer", "epoch", "round"],
    excerpt:
      "Recent Aptos blocks with height range filtering via `/blocks?start={oldest}&end={newest}`. Individual blocks live at `/block/{height}` with `overview` and `transactions` tabs.",
  },
  {
    title: "Validators & Staking",
    path: "/validators",
    keywords: [
      "validators",
      "validator",
      "staking",
      "delegation",
      "pool",
      "voting power",
      "commission",
      "apr",
      "apy",
      "nodes",
    ],
    excerpt:
      "Active Aptos validator set, staking pools, voting power, performance, and delegation pools. Tabs: `/validators/all` and `/validators/delegation`. Individual validator pages live at `/validator/{address}`.",
  },
  {
    title: "Coins & Fungible Assets",
    path: "/coins",
    keywords: [
      "coins",
      "coin",
      "fungible",
      "asset",
      "fa",
      "tokens",
      "apt",
      "usdc",
      "usdt",
      "supply",
      "holders",
      "verified",
    ],
    excerpt:
      "Directory of verified Aptos coins and Fungible Assets (FA). Coin detail pages live at `/coin/{type}` (e.g. `/coin/0x1::aptos_coin::AptosCoin`) and Fungible Asset pages live at `/fungible_asset/{address}` with `info`, `transactions`, and `holders` tabs.",
  },
  {
    title: "Network Analytics",
    path: "/analytics",
    keywords: [
      "analytics",
      "charts",
      "tps",
      "metrics",
      "daily active users",
      "dau",
      "gas",
      "supply",
      "stats",
      "mainnet",
    ],
    excerpt:
      "Aptos mainnet analytics charts including peak/average TPS, daily active users, daily user transactions, new accounts, gas usage, and supply metrics.",
  },
  {
    title: "Releases Hub — Network Deployments",
    path: "/releases/networks",
    keywords: [
      "releases",
      "deployments",
      "networks",
      "framework",
      "bytecode",
      "feature flags",
      "epoch",
      "genesis",
      "node version",
    ],
    excerpt:
      "Live Aptos deployment status across mainnet, testnet, and devnet: epoch, block height, framework release, max Move bytecode format, node release/commit, validator counts, and feature flag comparison.",
  },
  {
    title: "Releases Hub — Aptos Improvement Proposals (AIPs)",
    path: "/releases/aips",
    keywords: ["aips", "aip", "proposals", "governance", "standards"],
    excerpt:
      "Index of Aptos Improvement Proposals sourced from `aptos-foundation/AIPs` with AIP number, title, status, author, and source link.",
  },
  {
    title: "Releases Hub — SDKs & Tools",
    path: "/releases/sdks",
    keywords: [
      "sdks",
      "sdk",
      "cli",
      "tools",
      "typescript",
      "python",
      "rust",
      "go",
      "aptos-node",
      "releases",
    ],
    excerpt:
      "Latest stable releases and version history for the Aptos CLI, `aptos-node`, and the official TypeScript, Python, Rust, and Go SDKs.",
  },
  {
    title: "Settings & Move Bytecode Decompilation",
    path: "/settings",
    keywords: [
      "settings",
      "preferences",
      "language",
      "locale",
      "i18n",
      "utc",
      "timestamps",
      "decompile",
      "decompilation",
      "wasm",
      "api key",
      "rate limit",
    ],
    excerpt:
      "Configure Aptos Explorer preferences: UI language (31 shipped locales), UTC or local timestamps, in-browser WASM Move bytecode decompilation opt-in, and optional per-network Aptos API Gateway key overrides.",
  },
  {
    title: "In-App User Guide",
    path: "/guide",
    keywords: ["guide", "help", "documentation", "docs", "tutorial", "faq"],
    excerpt:
      "Built-in guide explaining how to search Aptos Explorer, switch networks, inspect transactions and accounts, view Move modules, and configure settings. `/help` redirects here.",
  },
  {
    title: "Run Move Script",
    path: "/run-script",
    keywords: ["run-script", "script", "bytecode", "simulate", "wallet"],
    excerpt:
      "Advanced interactive tool to paste compiled Move script bytecode, supply typed arguments, and simulate or submit a transaction from a connected wallet.",
  },
  {
    title: "Asset & Address Verification",
    path: "/verification",
    keywords: ["verification", "verified", "provenance", "scam", "trust"],
    excerpt:
      "Information on how token, coin, and known-address verification works in Aptos Explorer.",
  },
  {
    title: "LLM Documentation (Short & Full Reference)",
    path: "/llms.txt",
    keywords: [
      "llms",
      "llm",
      "ai",
      "agent",
      "markdown",
      "reference",
      "url templates",
      "api",
    ],
    excerpt:
      "Concise LLM reference at `/llms.txt` and comprehensive reference at `/llms-full.txt` covering all URL templates, tabs, Aptos REST/GraphQL endpoints, and worked examples.",
  },
  {
    title: "Agent Discovery Surfaces (API Catalog, Skills, MCP, A2A, Auth)",
    path: "/.well-known/agent-card.json",
    keywords: [
      "well-known",
      "agent",
      "discovery",
      "api-catalog",
      "agent-skills",
      "mcp",
      "webmcp",
      "a2a",
      "agent-card",
      "oauth",
      "auth",
      "robots",
    ],
    excerpt:
      "Machine-readable discovery endpoints: `/.well-known/search?q={query}` (Search for Agents), `/.well-known/api-catalog` (RFC 9727), `/.well-known/agent-skills/index.json`, `/.well-known/mcp/server-card.json`, `/.well-known/agent-card.json`, `/.well-known/oauth-protected-resource`, and `/auth.md`.",
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_.]+/i)
    .map((token) => token.replace(/^\.+|\.+$/g, ""))
    .filter((token) => token.length > 0);
}

function estimateMarkdownTokens(text: string): string {
  return String(Math.max(1, Math.ceil(text.length / 4)));
}

function truncateExcerpt(text: string, maxLen = MAX_EXCERPT_LENGTH): string {
  const normalized = text.replace(/\n{3,}/g, "\n\n").trim();
  if (normalized.length <= maxLen) return normalized;
  const slice = normalized.slice(0, maxLen);
  const breakAt = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
  const cut = breakAt > maxLen * 0.6 ? slice.slice(0, breakAt) : slice;
  return `${cut.trimEnd()}…`;
}

function inferPathForSection(heading: string, body: string): string {
  const h = heading.toLowerCase();
  if (h.includes("transaction")) return "/transactions";
  if (h.includes("account") || h.includes("ans")) return "/account/0x1";
  if (h.includes("object")) return "/object/0x1";
  if (h.includes("block")) return "/blocks";
  if (h.includes("validator")) return "/validators";
  if (h.includes("coin") || h.includes("fungible") || h.includes("token")) {
    return "/coins";
  }
  if (h.includes("analytic")) return "/analytics";
  if (h.includes("release") || h.includes("aip") || h.includes("sdk")) {
    return "/releases/networks";
  }
  if (h.includes("setting") || h.includes("decompil")) return "/settings";
  if (h.includes("guide") || h.includes("help")) return "/guide";
  if (h.includes("run script") || h.includes("run-script")) {
    return "/run-script";
  }
  if (h.includes("verif")) return "/verification";
  if (h.includes("api endpoint") || h.includes("api catalog")) {
    return "/.well-known/api-catalog";
  }
  if (h.includes("webmcp") || h.includes("mcp")) {
    return "/.well-known/mcp/server-card.json";
  }
  if (h.includes("agent") || h.includes("discovery")) {
    return "/.well-known/agent-card.json";
  }
  if (h.includes("search")) return "/?search=";

  // Fall back to the first explorer path mentioned in the section body.
  const pathMatch = body.match(
    /`(\/(?:transactions|blocks|validators|coins|analytics|releases(?:\/[a-z]+)?|settings|guide|verification|run-script|llms(?:-full)?\.txt|auth\.md|robots\.txt|\.well-known\/[^\s`]+))`/,
  );
  if (pathMatch?.[1]) return pathMatch[1];

  return "/llms-full.txt";
}

function makeDoc(
  id: string,
  title: string,
  path: string,
  excerpt: string,
  extraKeywords: string[] = [],
  boost = 1,
): IndexedDocument {
  const titleLower = title.toLowerCase();
  const pathLower = path.toLowerCase();
  const searchableBody = `${excerpt} ${extraKeywords.join(" ")}`;
  const bodyLower = searchableBody.toLowerCase();
  return {
    id,
    title,
    path,
    excerpt,
    titleLower,
    pathLower,
    bodyLower,
    titleTokens: new Set([
      ...tokenize(title),
      ...tokenize(path),
      ...extraKeywords.flatMap(tokenize),
    ]),
    bodyTokens: new Set(tokenize(searchableBody)),
    boost,
  };
}

function parseLlmsSections(llmsFullText: string): IndexedDocument[] {
  const docs: IndexedDocument[] = [];
  const lines = llmsFullText.split(/\r?\n/);

  let h2 = "";
  let h3 = "";
  let currentTitle = "";
  let buffer: string[] = [];
  let sectionIndex = 0;

  const flush = () => {
    const rawBody = buffer.join("\n").trim();
    buffer = [];
    if (!currentTitle || rawBody.length < 24) return;
    const path = inferPathForSection(currentTitle, rawBody);
    docs.push(
      makeDoc(
        `llms-${sectionIndex++}`,
        currentTitle,
        path,
        truncateExcerpt(rawBody),
        [],
        1.0,
      ),
    );
  };

  for (const line of lines) {
    const match = line.match(/^(#{2,4})\s+(.+?)\s*$/);
    if (match) {
      flush();
      const level = match[1].length;
      const heading = match[2].trim();
      if (level === 2) {
        h2 = heading;
        h3 = "";
        currentTitle = heading;
      } else if (level === 3) {
        h3 = heading;
        currentTitle = h2 ? `${h2} — ${heading}` : heading;
      } else {
        const prefix = h3 || h2;
        currentTitle = prefix ? `${prefix} — ${heading}` : heading;
      }
      continue;
    }

    if (line.trim() === "---") continue;
    buffer.push(line);
  }
  flush();

  return docs;
}

function buildCorePageDocs(): IndexedDocument[] {
  return CORE_SITE_PAGES.map((page, index) =>
    makeDoc(
      `page-${index}`,
      page.title,
      page.path,
      page.excerpt,
      page.keywords,
      1.25,
    ),
  );
}

function buildKnownAddressDocs(): IndexedDocument[] {
  const docs: IndexedDocument[] = [];
  for (const [address, label] of Object.entries(mainnetKnownAddresses)) {
    const branding = mainnetKnownAddressBranding[address];
    const shortAddr = address.replace(/^0x0+([0-9a-f]+)$/i, "0x$1");
    const path = `/account/${shortAddr.length <= 6 ? shortAddr : address}`;
    const excerptParts = [
      branding?.description ?? `Known Aptos mainnet account: ${label}.`,
      `Address: \`${address}\`.`,
      `Tabs: \`${path}/transactions\`, \`${path}/coins\`, \`${path}/resources\`, \`${path}/modules\`.`,
    ];
    docs.push(
      makeDoc(
        `addr-${address}`,
        `${label} (Mainnet Account)`,
        path,
        excerptParts.join(" "),
        [label, address, shortAddr, "account", "address"],
        1.1,
      ),
    );
  }
  return docs;
}

function buildHardCodedCoinDocs(): IndexedDocument[] {
  const docs: IndexedDocument[] = [];
  for (const [key, coin] of Object.entries(mainnetHardCodedCoins)) {
    if (coin.isBanned) continue;
    const path = coin.tokenAddress
      ? `/coin/${coin.tokenAddress}`
      : coin.faAddress
        ? `/fungible_asset/${coin.faAddress}`
        : `/coins`;
    const details = [
      `${coin.name} (${coin.symbol}) on Aptos mainnet.`,
      `Decimals: ${coin.decimals}.`,
    ];
    if (coin.tokenAddress) {
      details.push(`Coin type: \`${coin.tokenAddress}\`.`);
    }
    if (coin.faAddress) {
      details.push(`Fungible asset metadata: \`${coin.faAddress}\`.`);
    }
    docs.push(
      makeDoc(
        `coin-${key}`,
        `${coin.name} (${coin.symbol})`,
        path,
        details.join(" "),
        [
          coin.name,
          coin.symbol,
          coin.tokenAddress ?? "",
          coin.faAddress ?? "",
          "coin",
          "token",
          "fungible asset",
        ].filter(Boolean),
        1.15,
      ),
    );
  }
  return docs;
}

let cachedSourceText: string | null = null;
let cachedIndex: IndexedDocument[] | null = null;

function getSearchIndex(llmsFullText: string): IndexedDocument[] {
  if (cachedSourceText === llmsFullText && cachedIndex) {
    return cachedIndex;
  }
  cachedIndex = [
    ...buildCorePageDocs(),
    ...parseLlmsSections(llmsFullText),
    ...buildKnownAddressDocs(),
    ...buildHardCodedCoinDocs(),
  ];
  cachedSourceText = llmsFullText;
  return cachedIndex;
}

function standardizeHexAddress(hex: string): string {
  const clean = hex.toLowerCase().replace(/^0x/, "");
  return `0x${clean.padStart(64, "0")}`;
}

function detectIdentifierHits(query: string): AgentSearchHit[] {
  const trimmed = query.trim();
  const hits: AgentSearchHit[] = [];

  // Transaction version or block height (pure non-negative integer)
  if (/^\d{1,20}$/.test(trimmed)) {
    hits.push({
      title: `Transaction Version ${trimmed}`,
      path: `/txn/${trimmed}`,
      excerpt: `Inspect Aptos transaction version \`${trimmed}\` (overview, payments, events, payload, changes, balanceChange, trace).`,
      score: 1.0,
    });
    hits.push({
      title: `Block Height ${trimmed}`,
      path: `/block/${trimmed}`,
      excerpt: `Inspect Aptos block height \`${trimmed}\` (block metadata, proposer, timestamp, and contained transactions).`,
      score: 0.94,
    });
    return hits;
  }

  // Fully-qualified Move coin / struct type (e.g. 0x1::aptos_coin::AptosCoin)
  const structMatch = trimmed.match(
    /^(0x[0-9a-fA-F]{1,64})::([A-Za-z_][A-Za-z0-9_]*)::([A-Za-z_][A-Za-z0-9_]*)(?:<.+>)?$/,
  );
  if (structMatch) {
    const [, addr, moduleName] = structMatch;
    const encodedType = encodeURIComponent(trimmed).replace(/%3A/gi, ":");
    hits.push({
      title: `Move Coin / Struct: ${trimmed}`,
      path: `/coin/${encodedType}`,
      excerpt: `Inspect coin details, supply, transactions, and holders for \`${trimmed}\`.`,
      score: 1.0,
    });
    hits.push({
      title: `Move Module Source: ${addr}::${moduleName}`,
      path: `/account/${addr}/modules/code/${moduleName}`,
      excerpt: `View published source, decompiled bytecode, or disassembly for module \`${addr}::${moduleName}\`.`,
      score: 0.9,
    });
    return hits;
  }

  // Hex address or 32-byte transaction hash (0x...)
  if (/^0x[0-9a-fA-F]{1,64}$/.test(trimmed)) {
    const standardized = standardizeHexAddress(trimmed);
    const knownLabel = mainnetKnownAddresses[standardized];
    const branding = mainnetKnownAddressBranding[standardized];
    const accountTitle = knownLabel
      ? `${knownLabel} (${trimmed})`
      : `Account ${trimmed}`;
    const accountExcerpt = branding?.description
      ? `${branding.description} Tabs: \`/account/${trimmed}/transactions\`, \`/account/${trimmed}/coins\`, \`/account/${trimmed}/modules\`, \`/account/${trimmed}/resources\`.`
      : `Inspect Aptos account \`${trimmed}\` (transactions, coins, tokens, resources, modules, multisig, info).`;

    hits.push({
      title: accountTitle,
      path: `/account/${trimmed}`,
      excerpt: accountExcerpt,
      score: 1.0,
    });

    if (trimmed.length === 66) {
      hits.push({
        title: `Transaction Hash ${trimmed}`,
        path: `/txn/${trimmed}`,
        excerpt: `If \`${trimmed}\` is a 32-byte transaction hash, inspect it at \`/txn/${trimmed}\` (overview, events, payload, changes, balanceChange).`,
        score: 0.95,
      });
    }

    hits.push({
      title: `Move Object ${trimmed}`,
      path: `/object/${trimmed}`,
      excerpt: `Inspect \`${trimmed}\` as an Aptos Move Object (info, transactions, resources, modules).`,
      score: 0.88,
    });

    hits.push({
      title: `Fungible Asset ${trimmed}`,
      path: `/fungible_asset/${trimmed}`,
      excerpt: `If \`${trimmed}\` is a Fungible Asset metadata object, inspect supply, transactions, and holders at \`/fungible_asset/${trimmed}\`.`,
      score: 0.84,
    });
    return hits;
  }

  // ANS .apt / .petra name
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:apt|petra)$/i.test(trimmed)) {
    const normalized = trimmed.toLowerCase().endsWith(".petra")
      ? `${trimmed.toLowerCase()}.apt`
      : trimmed.toLowerCase();
    hits.push({
      title: `Aptos Name Service (ANS): ${normalized}`,
      path: `/account/${encodeURIComponent(normalized)}`,
      excerpt: `Resolve ANS name \`${normalized}\` and inspect the associated Aptos account (transactions, coins, tokens, resources, modules).`,
      score: 1.0,
    });
    hits.push({
      title: `Universal Search for ${normalized}`,
      path: `/?search=${encodeURIComponent(normalized)}`,
      excerpt: `Look up \`${normalized}\` via the interactive explorer search page.`,
      score: 0.86,
    });
    return hits;
  }

  return hits;
}

function scoreDocument(
  doc: IndexedDocument,
  queryLower: string,
  tokens: string[],
): number {
  let score = 0;
  let matchedTokens = 0;

  if (queryLower.length >= 2) {
    if (doc.titleLower.includes(queryLower)) {
      score += 10;
    } else if (doc.pathLower.includes(queryLower)) {
      score += 8;
    } else if (doc.bodyLower.includes(queryLower)) {
      score += 5;
    }
  }

  for (const token of tokens) {
    let tokenScore = 0;
    if (doc.titleTokens.has(token)) {
      tokenScore = 4.5;
    } else if (doc.bodyTokens.has(token)) {
      tokenScore = 2.0;
    } else if (token.length >= 3) {
      if (doc.titleLower.includes(token)) {
        tokenScore = 3.0;
      } else if (doc.bodyLower.includes(token)) {
        tokenScore = 1.0;
      }
    }

    if (tokenScore > 0) {
      matchedTokens += 1;
      score += tokenScore;
    }
  }

  if (score === 0) return 0;

  const coverage = tokens.length > 0 ? matchedTokens / tokens.length : 1;
  return score * (0.5 + 0.5 * coverage) * doc.boost;
}

export function searchExplorerContent(
  query: string,
  llmsFullText: string,
  limit = MAX_RESULTS,
): AgentSearchHit[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const identifierHits = detectIdentifierHits(trimmed);
  const index = getSearchIndex(llmsFullText);

  const rawTokens = tokenize(trimmed);
  const filteredTokens = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const queryTokens = filteredTokens.length > 0 ? filteredTokens : rawTokens;
  const queryLower = trimmed.toLowerCase();

  const scored: Array<{doc: IndexedDocument; rawScore: number}> = [];
  for (const doc of index) {
    const rawScore = scoreDocument(doc, queryLower, queryTokens);
    if (rawScore > 0) {
      scored.push({doc, rawScore});
    }
  }

  scored.sort((a, b) => b.rawScore - a.rawScore);

  const topRaw = scored[0]?.rawScore ?? 1;
  const seenPaths = new Set<string>();
  const results: AgentSearchHit[] = [];

  for (const hit of identifierHits) {
    if (seenPaths.has(hit.path)) continue;
    seenPaths.add(hit.path);
    results.push(hit);
    if (results.length >= limit) return results;
  }

  for (const {doc, rawScore} of scored) {
    if (seenPaths.has(doc.path)) continue;
    seenPaths.add(doc.path);
    // Normalize relative to best match into [0.40, 0.96] so identifier hits stay on top.
    const normalized = Math.min(
      0.96,
      Math.max(0.4, 0.4 + 0.56 * (rawScore / topRaw)),
    );
    results.push({
      title: doc.title,
      path: doc.path,
      excerpt: doc.excerpt,
      score: Number(normalized.toFixed(2)),
    });
    if (results.length >= limit) break;
  }

  return results;
}

function formatQuotedHeadingQuery(query: string): string {
  // Remove ASCII control characters (including CR/LF) and collapse whitespace
  // so the H1 heading is always a single clean line with both backslashes and
  // double quotes properly escaped.
  const withoutControls = Array.from(query, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? " " : ch;
  }).join("");
  return JSON.stringify(withoutControls.replace(/\s+/g, " ").trim());
}

function formatSearchResultsMarkdown(
  query: string,
  origin: string,
  hits: AgentSearchHit[],
): string {
  const quotedQuery = formatQuotedHeadingQuery(query);
  const encodedQuery = encodeURIComponent(query.trim());
  const lines: string[] = [`# Search results for: ${quotedQuery}`, ""];

  if (hits.length === 0) {
    lines.push(
      `No exact documentation or known-entity matches were found for ${quotedQuery}.`,
      "",
      `- **Interactive on-chain search:** ${origin}/?search=${encodedQuery}`,
      `- **Short LLM reference:** ${origin}/llms.txt`,
      `- **Full LLM reference:** ${origin}/llms-full.txt`,
      "",
    );
    return lines.join("\n");
  }

  lines.push(
    `Found ${hits.length} relevant ${hits.length === 1 ? "result" : "results"} on Aptos Explorer.`,
    "",
  );

  hits.forEach((hit, index) => {
    const url = `${origin}${hit.path}`;
    lines.push(
      `## ${index + 1}. ${hit.title}`,
      "",
      `- **URL:** ${url}`,
      `- **Relevance:** ${hit.score.toFixed(2)}`,
      "",
      hit.excerpt,
      "",
    );
  });

  lines.push(
    "---",
    "",
    `- **Live on-chain lookup:** ${origin}/?search=${encodedQuery}`,
    `- **Full reference:** ${origin}/llms-full.txt`,
    "",
  );

  return lines.join("\n");
}

function buildSearchHeaders(
  body: string,
  cacheControl: string,
  extra?: Record<string, string>,
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("Accept-Query", AGENT_SEARCH_ACCEPT_QUERY);
  headers.set("Cache-Control", cacheControl);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Link", DISCOVERY_LINK_HEADER);
  headers.set("X-Markdown-Tokens", estimateMarkdownTokens(body));
  headers.set("X-Content-Type-Options", "nosniff");
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      headers.set(key, value);
    }
  }
  return headers;
}

function markdownErrorResponse(
  status: number,
  body: string,
  method: string,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = buildSearchHeaders(body, "no-store", extraHeaders);
  return new Response(method === "HEAD" ? null : body, {status, headers});
}

function getQueryParam(request: Request): string | null {
  try {
    return new URL(request.url).searchParams.get("q");
  } catch {
    const queryIndex = request.url.indexOf("?");
    if (queryIndex === -1) return null;
    return new URLSearchParams(request.url.slice(queryIndex + 1)).get("q");
  }
}

async function extractQueryText(
  request: Request,
): Promise<{ok: true; query: string} | {ok: false; message: string}> {
  if (request.method === "QUERY") {
    const rawBody = await request.text();
    if (rawBody.length > MAX_QUERY_BODY_BYTES) {
      return {
        ok: false,
        message: `Query body exceeds the maximum length of ${MAX_QUERY_BODY_BYTES} bytes.`,
      };
    }

    const trimmedBody = rawBody.trim();
    if (trimmedBody.length > 0) {
      const contentType = (
        request.headers.get("content-type") ?? ""
      ).toLowerCase();
      if (contentType.includes("application/json")) {
        try {
          const parsed = JSON.parse(trimmedBody) as unknown;
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            "q" in parsed &&
            typeof (parsed as {q: unknown}).q === "string"
          ) {
            return {ok: true, query: (parsed as {q: string}).q};
          }
          return {
            ok: false,
            message:
              'JSON QUERY body must be an object with a string `"q"` field, e.g. `{"q": "validators"}`.',
          };
        } catch {
          return {
            ok: false,
            message: "Invalid JSON body for QUERY request.",
          };
        }
      }
      return {ok: true, query: trimmedBody};
    }

    const paramFallback = getQueryParam(request);
    if (paramFallback !== null) {
      return {ok: true, query: paramFallback};
    }
    return {
      ok: false,
      message:
        'Missing search query. Send plain text or `{"q": "..."}` in the QUERY body, or use `GET /.well-known/search?q={query}`.',
    };
  }

  const param = getQueryParam(request);
  if (param === null) {
    return {
      ok: false,
      message:
        "Missing required `q` query parameter. Example: `GET /.well-known/search?q=validators`.",
    };
  }
  return {ok: true, query: param};
}

/**
 * Serve Search for Agents at `/.well-known/search?q={query}` (GET, HEAD, QUERY).
 *
 * Must run in the outer SSR `fetch` in `app/ssr.tsx` BEFORE TanStack Start's
 * HTML-only Accept gate (which otherwise returns HTTP 406 for non-HTML Accept
 * headers such as `Accept: text/markdown`).
 */
export async function handleAgentSearchRequest(
  request: Request,
  llmsFullText: string,
): Promise<Response | null> {
  const pathname = getRequestPathname(request);
  if (pathname !== AGENT_SEARCH_PATH && pathname !== `${AGENT_SEARCH_PATH}/`) {
    return null;
  }

  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: ALLOWED_METHODS,
        "Accept-Query": AGENT_SEARCH_ACCEPT_QUERY,
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": ALLOWED_METHODS,
        "Access-Control-Allow-Headers": "Accept, Content-Type",
      },
    });
  }

  if (method !== "GET" && method !== "HEAD" && method !== "QUERY") {
    const body = [
      "# Method Not Allowed",
      "",
      `\`${AGENT_SEARCH_PATH}\` supports \`GET\`, \`HEAD\`, and \`QUERY\`.`,
      "",
      "- Example: `GET /.well-known/search?q=validators`",
      "",
    ].join("\n");
    return markdownErrorResponse(405, body, method, {Allow: ALLOWED_METHODS});
  }

  const extracted = await extractQueryText(request);
  if (!extracted.ok) {
    const body = ["# Invalid Search Request", "", extracted.message, ""].join(
      "\n",
    );
    return markdownErrorResponse(400, body, method);
  }

  const query = extracted.query.trim();
  if (query.length === 0) {
    const body = [
      "# Invalid Search Request",
      "",
      "Search query `q` must not be empty. Example: `GET /.well-known/search?q=validators`.",
      "",
    ].join("\n");
    return markdownErrorResponse(400, body, method);
  }

  if (query.length > MAX_QUERY_LENGTH) {
    const body = [
      "# Invalid Search Request",
      "",
      `Search query \`q\` exceeds the maximum length of ${MAX_QUERY_LENGTH} characters.`,
      "",
    ].join("\n");
    return markdownErrorResponse(400, body, method);
  }

  const origin = getRequestOrigin(request);
  const hits = searchExplorerContent(query, llmsFullText, MAX_RESULTS);
  const body = formatSearchResultsMarkdown(query, origin, hits);
  const cacheControl =
    method === "QUERY"
      ? "no-store"
      : "public, max-age=0, s-maxage=300, stale-while-revalidate=3600";
  const headers = buildSearchHeaders(body, cacheControl);

  return new Response(method === "HEAD" ? null : body, {
    status: 200,
    headers,
  });
}
