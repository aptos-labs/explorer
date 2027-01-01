// @vitest-environment jsdom
// Covers FEAT-TOKEN-001 — NFT token_uri metadata useQuery caching, 8s timeout, and no 4xx/5xx <img> fallback
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, render, waitFor} from "@testing-library/react";
import type {ReactNode} from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {Current_Token_Datas_V2} from "~/types/aptos";
import OverviewTab, {fetchTokenMetadataImageUrl} from "./OverviewTab";

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({tokenId: "0xtoken1"}),
}));

vi.mock("../../../api/hooks/useGetAccountTokens", () => ({
  useGetTokenOwners: () => ({data: []}),
}));

vi.mock("../../../components/HashButton", () => ({
  default: ({hash}: {hash: string}) => <span>{hash}</span>,
  HashType: {ACCOUNT: "account", OBJECT: "object", TRANSACTION: "transaction"},
}));

vi.mock("../../../components/IndividualPageContent/ContentBox", () => ({
  default: ({children}: {children: ReactNode}) => <div>{children}</div>,
}));

vi.mock("../../../components/IndividualPageContent/ContentRow", () => ({
  default: ({value}: {value: ReactNode}) => <div>{value}</div>,
}));

vi.mock(
  "../../../components/IndividualPageContent/ContentValue/IntegerValue",
  () => ({
    default: ({value}: {value: unknown}) => <span>{String(value ?? "")}</span>,
  }),
);

vi.mock("../../../components/IndividualPageContent/JsonViewCard", () => ({
  default: () => <div />,
}));

function makeToken(tokenUri: string): Current_Token_Datas_V2 {
  return {
    token_name: "Test NFT",
    token_uri: tokenUri,
    token_standard: "v2",
    token_data_id: "0xtoken1",
    token_properties: {},
    current_collection: {
      collection_name: "Test Collection",
      creator_address: "0xcreator",
      collection_id: "0xcollection",
      current_supply: 1,
      max_supply: 10,
    },
  } as unknown as Current_Token_Datas_V2;
}

describe("FEAT-TOKEN-001 — fetchTokenMetadataImageUrl", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts image and animation_url from 2xx JSON metadata", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({image: "https://cdn.example/nft.png"}), {
        status: 200,
        headers: {"content-type": "application/json"},
      }),
    );
    await expect(
      fetchTokenMetadataImageUrl("https://meta.example/1"),
    ).resolves.toBe("https://cdn.example/nft.png");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({animation_url: "https://cdn.example/anim.webp"}),
        {
          status: 200,
          headers: {"content-type": "application/json"},
        },
      ),
    );
    await expect(
      fetchTokenMetadataImageUrl("https://meta.example/2"),
    ).resolves.toBe("https://cdn.example/anim.webp");
  });

  it("returns direct URL when content-type is image/*", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("binary", {
        status: 200,
        headers: {"content-type": "image/png"},
      }),
    );
    await expect(
      fetchTokenMetadataImageUrl("https://cdn.example/image-no-ext"),
    ).resolves.toBe("https://cdn.example/image-no-ext");
  });

  it("returns null on HTTP 4xx/5xx so callers skip the <img> fallback", async () => {
    for (const status of [404, 429, 500]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response("error", {status}),
      );
      await expect(
        fetchTokenMetadataImageUrl(`https://meta.example/err-${status}`),
      ).resolves.toBeNull();
    }
  });

  it("aborts and returns null when metadata fetch exceeds the timeout", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    await expect(
      fetchTokenMetadataImageUrl("https://slow.example/meta", undefined, 25),
    ).resolves.toBeNull();
  });
});

describe("FEAT-TOKEN-001 — OverviewTab metadata query & fallback behavior", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("skips rendering <img> when token_uri fetch fails with HTTP 404 or 429", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Too Many Requests", {status: 429}));

    const queryClient = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const {container} = render(
      <QueryClientProvider client={queryClient}>
        <OverviewTab data={makeToken("https://meta.example/rate-limited")} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
    // Wait for query to settle and verify no <img> fallback was rendered
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    expect(container.querySelector("img")).toBeNull();
  });

  it("caches resolved metadata in React Query across tab remounts", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({image: "https://cdn.example/cached.png"}), {
        status: 200,
        headers: {"content-type": "application/json"},
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: {queries: {retry: false}},
    });
    const token = makeToken("https://meta.example/cached");

    const first = render(
      <QueryClientProvider client={queryClient}>
        <OverviewTab data={token} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const img = first.container.querySelector("img");
      expect(img?.getAttribute("src")).toBe("https://cdn.example/cached.png");
    });
    first.unmount();

    const second = render(
      <QueryClientProvider client={queryClient}>
        <OverviewTab data={token} />
      </QueryClientProvider>,
    );
    const img = second.container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://cdn.example/cached.png");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
