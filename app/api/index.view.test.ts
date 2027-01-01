// Covers FEAT-RATELIMIT-002 — view() normalizes errors via withResponseError
import {afterEach, describe, expect, it, vi} from "vitest";
import {emitRateLimit} from "../context/rate-limit/rateLimitEvents";
import {ResponseErrorType} from "./client";
import {view} from "./index";
import type {AptosClient} from "./legacyClient";

vi.mock("../context/rate-limit/rateLimitEvents", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../context/rate-limit/rateLimitEvents")
    >();
  return {
    ...actual,
    emitRateLimit: vi.fn(),
  };
});

describe("view() error normalization", () => {
  const request = {
    function: "0x1::coin::balance",
    type_arguments: ["0x1::aptos_coin::AptosCoin"],
    arguments: ["0x1"],
  };

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns move values and defaults non-numeric ledgerVersion to undefined", async () => {
    const mockClient = {
      view: vi.fn().mockResolvedValue(["42"]),
    } as unknown as AptosClient;

    await expect(view(request, mockClient, "not-a-number")).resolves.toEqual([
      "42",
    ]);
    expect(mockClient.view).toHaveBeenCalledWith(request, undefined);

    await expect(view(request, mockClient, "12345")).resolves.toEqual(["42"]);
    expect(mockClient.view).toHaveBeenLastCalledWith(request, "12345");
  });

  it("normalizes HTTP 429 into ResponseErrorType.TOO_MANY_REQUESTS and emits rate limit", async () => {
    const err429 = Object.assign(new Error("Aptos API error 429: slow down"), {
      status: 429,
      headers: new Headers({"Retry-After": "10"}),
    });
    const mockClient = {
      view: vi.fn().mockRejectedValue(err429),
    } as unknown as AptosClient;

    await expect(view(request, mockClient)).rejects.toEqual({
      type: ResponseErrorType.TOO_MANY_REQUESTS,
      retryAfterMs: 10_000,
    });
    expect(emitRateLimit).toHaveBeenCalledTimes(1);
  });

  it("normalizes HTTP 400 into ResponseErrorType.INVALID_INPUT while preserving error detail", async () => {
    const err400 = Object.assign(
      new Error('Aptos API error 400: {"message":"Move abort"}'),
      {status: 400},
    );
    const mockClient = {
      view: vi.fn().mockRejectedValue(err400),
    } as unknown as AptosClient;

    await expect(view(request, mockClient)).rejects.toEqual({
      type: ResponseErrorType.INVALID_INPUT,
      message: 'Invalid request: Aptos API error 400: {"message":"Move abort"}',
    });
    expect(emitRateLimit).not.toHaveBeenCalled();
  });

  it("normalizes HTTP 404 into ResponseErrorType.NOT_FOUND", async () => {
    const err404 = Object.assign(new Error("Aptos API error 404: not found"), {
      status: 404,
    });
    const mockClient = {
      view: vi.fn().mockRejectedValue(err404),
    } as unknown as AptosClient;

    await expect(view(request, mockClient)).rejects.toEqual({
      type: ResponseErrorType.NOT_FOUND,
      message: undefined,
    });
  });
});
