/**
 * Client-safe Search for Agents metadata constants and formatters.
 *
 * Kept separate from `agentSearch.ts` so `app/routes/__root.tsx` can advertise
 * the `agent:*` HTML `<meta>` tags without pulling server-only search indexing
 * data into the client bundle.
 */

export const AGENT_SEARCH_PATH = "/.well-known/search";

export const AGENT_SEARCH_INSTRUCTIONS =
  "Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown.";

export const AGENT_SEARCH_METHOD = "GET";

export const AGENT_SEARCH_DOCUMENTATION =
  "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/";

/**
 * RFC draft-ietf-httpbis-safe-method-w-body `Accept-Query` value advertising
 * the media types accepted by `QUERY /.well-known/search`.
 */
export const AGENT_SEARCH_ACCEPT_QUERY = "text/plain, application/json";

export function getAgentSearchEndpoint(origin: string): string {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  return `${normalizedOrigin}${AGENT_SEARCH_PATH}?q={query}`;
}

export function getAgentSearchMetaTags(origin: string) {
  return [
    {name: "agent:instructions", content: AGENT_SEARCH_INSTRUCTIONS},
    {name: "agent:endpoint", content: getAgentSearchEndpoint(origin)},
    {name: "agent:method", content: AGENT_SEARCH_METHOD},
    {name: "agent:documentation", content: AGENT_SEARCH_DOCUMENTATION},
  ] as const;
}

export function formatAgentSearchFrontMatter(origin: string): string {
  const endpoint = getAgentSearchEndpoint(origin);
  return [
    "---",
    "agent:",
    `  instructions: ${JSON.stringify(AGENT_SEARCH_INSTRUCTIONS)}`,
    `  endpoint: ${JSON.stringify(endpoint)}`,
    `  method: ${JSON.stringify(AGENT_SEARCH_METHOD)}`,
    `  documentation: ${JSON.stringify(AGENT_SEARCH_DOCUMENTATION)}`,
    "---",
    "",
    "",
  ].join("\n");
}
