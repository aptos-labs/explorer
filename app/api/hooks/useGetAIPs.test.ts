// @vitest-environment jsdom
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {act, renderHook, waitFor} from "@testing-library/react";
import {createElement, type ReactNode} from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {
  type AIP,
  cleanAuthors,
  clearAipsCache,
  fetchAIPs,
  useGetAIPs,
} from "./useGetAIPs";

function aipContent(n: number): string {
  return `---
aip: ${n}
title: AIP ${n}
author: Author
Status: Draft
---
`;
}

const TREE_25 = {
  tree: Array.from({length: 25}, (_, i) => ({
    path: `aips/aip-${String(i + 1).padStart(3, "0")}-slug.md`,
  })),
};

function committedAips(count: number): AIP[] {
  return Array.from({length: count}, (_, i) => ({
    number: i + 1,
    title: `AIP ${i + 1}`,
    status: "Draft",
    author: "Author",
    githubUrl: `https://github.com/aptos-foundation/AIPs/blob/main/aips/aip-${String(i + 1).padStart(3, "0")}-slug.md`,
  }));
}

/** Stalls raw fetches for AIP numbers > `stallAfterNumber` until `release()`. */
function createGatedFetchMock(stallAfterNumber: number) {
  let releaseSecondBatch!: () => void;
  const secondBatchGate = new Promise<void>((resolve) => {
    releaseSecondBatch = resolve;
  });
  let rawFetchCount = 0;

  const fetchMock = vi.fn().mockImplementation((url: string) => {
    if (url.includes("git/trees")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(TREE_25),
      });
    }
    const m = url.match(/aip-(\d+)-slug\.md/);
    const n = m ? parseInt(m[1], 10) : 0;
    if (n > stallAfterNumber) {
      rawFetchCount += 1;
      return secondBatchGate.then(() => ({
        ok: true,
        text: () => Promise.resolve(aipContent(n)),
      }));
    }
    if (n > 0) rawFetchCount += 1;
    return Promise.resolve({
      ok: true,
      text: () => Promise.resolve(aipContent(n)),
    });
  });

  return {
    fetchMock,
    releaseSecondBatch: () => releaseSecondBatch(),
    rawFetchCount: () => rawFetchCount,
  };
}

let hooksTestQueryClient = new QueryClient();

function hooksTestWrapper({children}: {children: ReactNode}) {
  return createElement(
    QueryClientProvider,
    {client: hooksTestQueryClient},
    children,
  );
}

const MOCK_TREE = {
  tree: [
    // legacy filename shape (pre-2024)
    {path: "aips/aip-1.md", sha: "abc"},
    // current filename shape: zero-padded number + slug
    {path: "aips/aip-042-on-chain-randomness.md", sha: "def"},
    {path: "README.md", sha: "ghi"}, // should be filtered out
    {path: "aips/template.md", sha: "jkl"}, // should be filtered out
    {path: "aips/TEMPLATE.md", sha: "mno"}, // should be filtered out
  ],
};

const AIP_1_CONTENT = `---
aip: 1
title: Proposer Selection
author: Alice
Status: Final
---
Content here.
`;

const AIP_42_CONTENT = `---
aip: 42
title: On-chain Randomness
author: Bob <bob@example.com>
Status: Draft
---
Content here.
`;

afterEach(() => {
  clearAipsCache();
  vi.restoreAllMocks();
});

describe("cleanAuthors", () => {
  it("passes plain comma-separated handles through verbatim", () => {
    expect(cleanAuthors("davidiw, wrwg, msmouse")).toBe(
      "davidiw, wrwg, msmouse",
    );
  });

  it("strips angle-bracketed emails", () => {
    expect(
      cleanAuthors("Alice <alice@example.com>, Bob <bob@example.com>"),
    ).toBe("Alice, Bob");
  });

  it("strips angle-bracketed URLs (github links etc.)", () => {
    expect(cleanAuthors("Alice <https://github.com/alice>")).toBe("Alice");
  });

  it("strips parenthesized github links and @handles", () => {
    expect(cleanAuthors("Alice (https://github.com/alice), Bob (@bob)")).toBe(
      "Alice, Bob",
    );
  });

  it("collapses markdown links to the link text", () => {
    expect(
      cleanAuthors("[Alice](https://github.com/alice), [Bob](mailto:b@x.io)"),
    ).toBe("Alice, Bob");
  });

  it("strips bare URLs that aren't wrapped in punctuation", () => {
    expect(cleanAuthors("Alice https://github.com/alice")).toBe("Alice");
  });

  it("collapses extra whitespace and drops empty tokens", () => {
    expect(cleanAuthors("Alice  ,   ,  Bob")).toBe("Alice, Bob");
  });

  it("strips nested brackets/parens via fixed-point loop (CodeQL multi-char sanitization)", () => {
    // A single pass of `<[^>]*>` would leak the inner `<script>` out of
    // `<<script>>`. Looping until stable reduces it to nothing — the
    // CodeQL mitigation for "Incomplete multi-character sanitization".
    expect(cleanAuthors("Alice <<script>>")).toBe("Alice");
    expect(cleanAuthors("Bob ((nested))")).toBe("Bob");
    // Markdown link wrapping that would survive a single pass:
    expect(cleanAuthors("[[Alice](https://x.io)](https://x.io)")).toBe("Alice");
  });
});

describe("fetchAIPs", () => {
  it("returns parsed AIPs sorted by number, filtering non-AIP files", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("git/trees")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(MOCK_TREE),
          });
        }
        if (url.includes("aip-1.md")) {
          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve(AIP_1_CONTENT),
          });
        }
        if (url.includes("aip-042-on-chain-randomness.md")) {
          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve(AIP_42_CONTENT),
          });
        }
        return Promise.resolve({ok: false, status: 404});
      }),
    );

    const result = await fetchAIPs();

    expect(result).toHaveLength(2);
    expect(result[0].number).toBe(1);
    expect(result[0].title).toBe("Proposer Selection");
    expect(result[0].status).toBe("Final");
    expect(result[0].author).toBe("Alice");
    expect(result[0].githubUrl).toContain("aip-1.md");
    // Even though the filename uses zero-padding (042), the canonical AIP
    // number comes from frontmatter `aip: 42`.
    expect(result[1].number).toBe(42);
    expect(result[1].githubUrl).toContain("aip-042-on-chain-randomness.md");
    // The frontmatter author was `Bob <bob@example.com>` — the explorer
    // strips the angle-bracketed email so the table shows only the name.
    expect(result[1].author).toBe("Bob");
  });

  it("calls onBatch with sorted partial results after each batch", async () => {
    const manyFiles = Array.from({length: 25}, (_, i) => ({
      path: `aips/aip-${String(i + 1).padStart(3, "0")}-slug.md`,
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("git/trees")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({tree: manyFiles}),
          });
        }
        const m = url.match(/aip-(\d+)-slug\.md/);
        const n = m ? parseInt(m[1], 10) : 0;
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(`---
aip: ${n}
title: AIP ${n}
author: Author
Status: Draft
---
`),
        });
      }),
    );

    const batches: number[][] = [];
    await fetchAIPs({
      onBatch: (partial) => {
        batches.push(partial.map((a) => a.number));
      },
    });

    expect(batches.length).toBe(2);
    expect(batches[0]).toHaveLength(20);
    expect(batches[1]).toHaveLength(25);
    expect(batches[1][0]).toBe(1);
    expect(batches[1][24]).toBe(25);
  });

  it("throws AbortError before the next batch when aborted after the first onBatch", async () => {
    const ac = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("git/trees")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(TREE_25),
          });
        }
        const m = url.match(/aip-(\d+)-slug\.md/);
        const n = m ? parseInt(m[1], 10) : 0;
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(aipContent(n)),
        });
      }),
    );

    const promise = fetchAIPs({
      signal: ac.signal,
      onBatch: (partial) => {
        if (partial.length === 20) ac.abort();
      },
    });

    await expect(promise).rejects.toMatchObject({name: "AbortError"});
  });

  it("throws AbortError after a batch when the signal aborts during file fetches", async () => {
    const ac = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("git/trees")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(TREE_25),
          });
        }
        const m = url.match(/aip-(\d+)-slug\.md/);
        const n = m ? parseInt(m[1], 10) : 0;
        if (n > 20) {
          return new Promise((_resolve, reject) => {
            ac.signal.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          });
        }
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(aipContent(n)),
        });
      }),
    );

    const batches: number[] = [];
    const promise = fetchAIPs({
      signal: ac.signal,
      onBatch: (partial) => {
        batches.push(partial.length);
      },
    });

    await waitFor(() => expect(batches).toContain(20));
    ac.abort();
    await expect(promise).rejects.toMatchObject({name: "AbortError"});
  });

  it("throws RATE_LIMITED with status 403 when GitHub returns 403", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ok: false, status: 403}));

    await expect(fetchAIPs()).rejects.toMatchObject({
      message: "RATE_LIMITED",
      status: 403,
    });
  });

  it("throws when the GitHub tree response is truncated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({tree: [{path: "aips/aip-1.md"}], truncated: true}),
      }),
    );

    await expect(fetchAIPs()).rejects.toThrow("truncated");
  });

  it("strips trailing YAML-style ' # comment' annotations from frontmatter values", async () => {
    // Some AIPs decorate the status with a discussion link, e.g.
    //   Status: Draft # discussion: https://github.com/.../issues/123
    // The explorer should show "Draft", not the whole annotated string.
    const ANNOTATED = `---
aip: 7
title: Annotated Example # not a real header
author: Carol
Status: Draft # discussion: https://example.com/issues/1
quoted: "Has #hash in quotes"
---
Body.
`;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("git/trees")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({tree: [{path: "aips/aip-007-annotated.md"}]}),
          });
        }
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(ANNOTATED),
        });
      }),
    );

    const result = await fetchAIPs();
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe("Draft");
    expect(result[0].title).toBe("Annotated Example");
  });

  it("does not send Authorization headers to raw.githubusercontent.com", async () => {
    // `raw.githubusercontent.com` doesn't accept GitHub-API auth headers and a
    // cross-origin preflight on Authorization would fail there, silently
    // dropping AIP rows. Make sure the fetcher only sends auth to api.github.com.
    vi.stubEnv("VITE_GITHUB_TOKEN", "ghp_test_token");
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes("git/trees")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(MOCK_TREE),
        });
      }
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(AIP_1_CONTENT),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await fetchAIPs();

    for (const call of fetchMock.mock.calls) {
      const [url, init] = call as [string, RequestInit | undefined];
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url.startsWith("https://raw.githubusercontent.com/")) {
        expect(headers.Authorization).toBeUndefined();
      }
    }
    // The api.github.com call must still carry the Authorization header.
    const apiCall = fetchMock.mock.calls.find(([u]) =>
      (u as string).startsWith("https://api.github.com/"),
    );
    expect(apiCall).toBeDefined();
    const apiHeaders = (apiCall?.[1] as RequestInit | undefined)?.headers as
      | Record<string, string>
      | undefined;
    expect(apiHeaders?.Authorization).toBe("Bearer ghp_test_token");
  });

  it("skips files whose raw content fails without aborting the whole fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("git/trees")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                tree: [
                  {path: "aips/aip-001-proposer.md", sha: "abc"},
                  {path: "aips/aip-002-something.md", sha: "xyz"},
                ],
              }),
          });
        }
        if (url.includes("aip-001-proposer.md")) {
          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve(AIP_1_CONTENT),
          });
        }
        // aip-002 fails
        return Promise.resolve({ok: false, status: 500});
      }),
    );

    const result = await fetchAIPs();
    expect(result).toHaveLength(1);
    expect(result[0].number).toBe(1);
  });
});

describe("useGetAIPs progressive cache", () => {
  it("shows the first batch while loading, refetches after cancel, and commits only on success", async () => {
    const {fetchMock, releaseSecondBatch} = createGatedFetchMock(20);
    vi.stubGlobal("fetch", fetchMock);

    hooksTestQueryClient = new QueryClient({
      defaultOptions: {queries: {retry: false, staleTime: 0}},
    });

    const first = renderHook(() => useGetAIPs(), {wrapper: hooksTestWrapper});
    await waitFor(() => expect(first.result.current.aips).toHaveLength(20));
    expect(hooksTestQueryClient.getQueryData(["aips"])).toBeUndefined();

    const treeFetchesBeforeRemount = fetchMock.mock.calls.filter(([url]) =>
      (url as string).includes("git/trees"),
    ).length;

    first.unmount();

    const second = renderHook(() => useGetAIPs(), {wrapper: hooksTestWrapper});
    await waitFor(() => expect(second.result.current.aips).toHaveLength(20));
    const treeFetchesAfterRemount = fetchMock.mock.calls.filter(([url]) =>
      (url as string).includes("git/trees"),
    ).length;
    expect(treeFetchesAfterRemount).toBeGreaterThan(treeFetchesBeforeRemount);

    releaseSecondBatch();
    await waitFor(() => expect(second.result.current.aips).toHaveLength(25));
    expect(hooksTestQueryClient.getQueryData<AIP[]>(["aips"])).toHaveLength(25);

    second.unmount();
  });

  it("keeps the committed full list during a stalled background refresh and after cancel", async () => {
    const {fetchMock, releaseSecondBatch, rawFetchCount} =
      createGatedFetchMock(20);
    vi.stubGlobal("fetch", fetchMock);

    hooksTestQueryClient = new QueryClient({
      defaultOptions: {queries: {retry: false, staleTime: 0}},
    });
    hooksTestQueryClient.setQueryData(["aips"], committedAips(25));

    const {result, unmount} = renderHook(() => useGetAIPs(), {
      wrapper: hooksTestWrapper,
    });

    act(() => {
      void result.current.refetch();
    });
    await waitFor(() => expect(rawFetchCount()).toBeGreaterThanOrEqual(20));

    expect(result.current.aips).toHaveLength(25);
    expect(hooksTestQueryClient.getQueryData<AIP[]>(["aips"])).toHaveLength(25);

    unmount();

    expect(hooksTestQueryClient.getQueryData<AIP[]>(["aips"])).toHaveLength(25);

    releaseSecondBatch();
  });

  it("hydrates immediately from localStorage cache without refetching while fresh", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes("git/trees")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(MOCK_TREE),
        });
      }
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(AIP_1_CONTENT),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    // First mount populates localStorage cache
    hooksTestQueryClient = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const first = renderHook(() => useGetAIPs(), {wrapper: hooksTestWrapper});
    await waitFor(() => expect(first.result.current.aips).toHaveLength(2));
    first.unmount();
    const callsAfterFirst = fetchMock.mock.calls.length;

    // Fresh QueryClient (simulating page reload) reads localStorage without firing GitHub requests
    hooksTestQueryClient = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const second = renderHook(() => useGetAIPs(), {wrapper: hooksTestWrapper});
    expect(second.result.current.aips).toHaveLength(2);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
    second.unmount();
  });
});
