// @vitest-environment jsdom
// Covers FEAT-TXN-006 — useGetTableItemsMetadata does not mutate caller's handles prop
import {renderHook} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";

const useQueryMock = vi.hoisted(() =>
  vi.fn((_options?: unknown) => ({
    data: undefined,
    isLoading: false,
    error: null,
  })),
);

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

vi.mock("../../global-config", () => ({
  useSdkV2Client: () => ({queryIndexer: vi.fn()}),
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

vi.mock("./useGraphqlClient", () => ({
  useGetIsGraphqlClientSupported: () => true,
}));

import {useGetTableItemsMetadata} from "./useGetTableItemData";

describe("useGetTableItemsMetadata", () => {
  it("sorts handles for a stable queryKey without mutating the caller's array", () => {
    useQueryMock.mockClear();
    const handles = ["0xccc", "0xaaa", "0xbbb"];
    const frozenSnapshot = [...handles];

    renderHook(() => useGetTableItemsMetadata(handles));

    expect(handles).toEqual(frozenSnapshot);
    expect(useQueryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          "tableItemsMetadata",
          "0xaaa,0xbbb,0xccc",
          "https://api.mainnet.aptoslabs.com/v1",
        ],
        enabled: true,
      }),
    );
  });
});
