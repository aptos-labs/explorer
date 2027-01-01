// @vitest-environment jsdom
// Covers H4 — useGetCoinMetadata extracts module account address and asset metadata hooks enforce enabled guards.
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cleanup, renderHook} from "@testing-library/react";
import type React from "react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {useGetAssetMetadata} from "./useGetAssetMetadata";
import {useGetCoinMetadata} from "./useGetCoinMetadata";
import {useGetCoinSupplyLimit} from "./useGetCoinSupplyLimit";
import {useGetFaMetadata} from "./useGetFaMetadata";
import {useGetFASupply} from "./useGetFaSupply";

const mockUseGetAccountResource = vi.fn();
const mockView = vi.fn();

vi.mock("./useGetAccountResource", () => ({
  useGetAccountResource: (...args: unknown[]) =>
    mockUseGetAccountResource(...args),
}));

vi.mock("../../global-config", () => ({
  useAptosClient: () => ({}),
  useNetworkValue: () => "https://api.mainnet.aptoslabs.com/v1",
}));

vi.mock("..", () => ({
  view: (...args: unknown[]) => mockView(...args),
}));

function wrapper({children}: {children: React.ReactNode}) {
  const client = new QueryClient({
    defaultOptions: {queries: {retry: false}},
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("H4 — coin/FA metadata address extraction and enabled guards", () => {
  afterEach(() => {
    cleanup();
    mockUseGetAccountResource.mockReset();
    mockView.mockReset();
  });

  it("useGetCoinMetadata passes only the module account address (coinType.split('::')[0])", () => {
    mockUseGetAccountResource.mockReturnValue({
      data: undefined,
      isLoading: false,
    });

    renderHook(() => useGetCoinMetadata("0x1::aptos_coin::AptosCoin"));

    expect(mockUseGetAccountResource).toHaveBeenCalledWith(
      "0x1",
      "0x1::coin::CoinInfo<0x1::aptos_coin::AptosCoin>",
      undefined,
      {enabled: true},
    );
  });

  it("useGetCoinMetadata disables the query when coinType is empty, lacks '::', or enabled is false", () => {
    mockUseGetAccountResource.mockReturnValue({
      data: undefined,
      isLoading: false,
    });

    renderHook(() => useGetCoinMetadata(""));
    expect(mockUseGetAccountResource).toHaveBeenLastCalledWith(
      undefined,
      "0x1::coin::CoinInfo<>",
      undefined,
      {enabled: false},
    );

    renderHook(() => useGetCoinMetadata("0xa"));
    expect(mockUseGetAccountResource).toHaveBeenLastCalledWith(
      undefined,
      "0x1::coin::CoinInfo<0xa>",
      undefined,
      {enabled: false},
    );

    renderHook(() =>
      useGetCoinMetadata("0x1::aptos_coin::AptosCoin", {enabled: false}),
    );
    expect(mockUseGetAccountResource).toHaveBeenLastCalledWith(
      "0x1",
      "0x1::coin::CoinInfo<0x1::aptos_coin::AptosCoin>",
      undefined,
      {enabled: false},
    );
  });

  it("useGetAssetMetadata enables only the matching coin or FA branch and disables both on empty address", () => {
    mockUseGetAccountResource.mockReturnValue({
      data: undefined,
      isLoading: false,
    });

    // Empty address -> both coin and FA queries disabled
    renderHook(() => useGetAssetMetadata(""), {wrapper});
    expect(mockUseGetAccountResource).toHaveBeenCalledWith(
      undefined,
      "0x1::coin::CoinInfo<>",
      undefined,
      {enabled: false},
    );
    expect(mockView).not.toHaveBeenCalled();

    mockUseGetAccountResource.mockClear();

    // Coin type -> coin enabled, FA view not called
    renderHook(() => useGetAssetMetadata("0x1::aptos_coin::AptosCoin"), {
      wrapper,
    });
    expect(mockUseGetAccountResource).toHaveBeenCalledWith(
      "0x1",
      "0x1::coin::CoinInfo<0x1::aptos_coin::AptosCoin>",
      undefined,
      {enabled: true},
    );
    expect(mockView).not.toHaveBeenCalled();

    mockUseGetAccountResource.mockClear();

    // FA address -> coin disabled, FA view enabled
    mockView.mockResolvedValue(["Aptos Coin", "APT", 8]);
    renderHook(() => useGetAssetMetadata("0xa"), {wrapper});
    expect(mockUseGetAccountResource).toHaveBeenCalledWith(
      undefined,
      "0x1::coin::CoinInfo<>",
      undefined,
      {enabled: false},
    );
    expect(mockView).toHaveBeenCalledTimes(1);
  });

  it("useGetFaMetadata, useGetFASupply, and useGetCoinSupplyLimit skip view calls when disabled or empty", () => {
    renderHook(() => useGetFaMetadata(""), {wrapper});
    renderHook(() => useGetFaMetadata("0xa", {enabled: false}), {wrapper});
    renderHook(() => useGetFASupply(""), {wrapper});
    renderHook(() => useGetFASupply("0xa", {enabled: false}), {wrapper});
    renderHook(() => useGetCoinSupplyLimit(""), {wrapper});
    renderHook(
      () =>
        useGetCoinSupplyLimit("0x1::aptos_coin::AptosCoin", {enabled: false}),
      {wrapper},
    );

    expect(mockView).not.toHaveBeenCalled();
  });
});
