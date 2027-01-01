// Covers FEAT-ACCOUNT-002 — skip unnecessary paired-coin RPC lookups & filter confidential probes
import {Network} from "@aptos-labs/ts-sdk";
import {describe, expect, it} from "vitest";
import {
  CoinVerificationFilterType,
  matchesCoinVerificationFilter,
} from "../../pages/Account/utils/coinVerificationFilter";
import {
  needsPairedCoinVerificationLookup,
  resolvePairedCoinFromCoinList,
  VerifiedType,
} from "./VerifiedCell";

describe("needsPairedCoinVerificationLookup", () => {
  it("skips paired_coin RPC lookups for coins, already-verified/native/banned FAs, and non-mainnet", () => {
    // Legacy Coin type
    expect(
      needsPairedCoinVerificationLookup(
        {id: "0x1::aptos_coin::AptosCoin", known: true},
        Network.MAINNET,
      ),
    ).toBe(false);

    // Native FA (0xa)
    expect(
      needsPairedCoinVerificationLookup(
        {id: "0xa", known: true},
        Network.MAINNET,
      ),
    ).toBe(false);

    // Community-verified Panora FA
    expect(
      needsPairedCoinVerificationLookup(
        {
          id: "0xbae207659db88bea0cbead6da0ed00aac12edcdda169e591cd41c94180b46f3b",
          known: true,
          isInPanoraTokenList: true,
        },
        Network.MAINNET,
      ),
    ).toBe(false);

    // Banned FA
    expect(
      needsPairedCoinVerificationLookup(
        {
          id: "0x1111111111111111111111111111111111111111111111111111111111111111",
          known: true,
          isBanned: true,
        },
        Network.MAINNET,
      ),
    ).toBe(false);

    // Non-mainnet (verification disabled)
    expect(
      needsPairedCoinVerificationLookup(
        {
          id: "0x2222222222222222222222222222222222222222222222222222222222222222",
          known: false,
        },
        Network.TESTNET,
      ),
    ).toBe(false);
  });

  it("enables paired_coin lookup for unverified or recognized mainnet FAs", () => {
    expect(
      needsPairedCoinVerificationLookup(
        {
          id: "0x2222222222222222222222222222222222222222222222222222222222222222",
          known: false,
        },
        Network.MAINNET,
      ),
    ).toBe(true);

    expect(
      needsPairedCoinVerificationLookup(
        {
          id: "0x2222222222222222222222222222222222222222222222222222222222222222",
          known: true,
        },
        Network.MAINNET,
      ),
    ).toBe(true);
  });
});

describe("resolvePairedCoinFromCoinList", () => {
  it("resolves paired legacy coin type locally from Panora coin list without RPC", () => {
    const faAddr =
      "0x00000000000000000000000000000000000000000000000000000000000000aa";
    const coinList = [
      {
        faAddress: "0xaa",
        tokenAddress: "0x123::my_coin::MyCoin",
      },
    ];
    expect(resolvePairedCoinFromCoinList(faAddr, coinList as never)).toEqual({
      known: true,
      pairedCoin: "0x123::my_coin::MyCoin",
    });
    expect(resolvePairedCoinFromCoinList("0xbb", coinList as never)).toEqual({
      known: false,
      pairedCoin: null,
    });
    expect(resolvePairedCoinFromCoinList(faAddr, undefined)).toEqual({
      known: false,
      pairedCoin: null,
    });
  });
});

describe("matchesCoinVerificationFilter", () => {
  it("matches only verified/native levels under VERIFIED filter", () => {
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.NATIVE_TOKEN,
        CoinVerificationFilterType.VERIFIED,
      ),
    ).toBe(true);
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.COMMUNITY_VERIFIED,
        CoinVerificationFilterType.VERIFIED,
      ),
    ).toBe(true);
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.RECOGNIZED,
        CoinVerificationFilterType.VERIFIED,
      ),
    ).toBe(false);
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.UNVERIFIED,
        CoinVerificationFilterType.VERIFIED,
      ),
    ).toBe(false);
  });

  it("includes RECOGNIZED under RECOGNIZED filter and all levels under ALL/NONE", () => {
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.RECOGNIZED,
        CoinVerificationFilterType.RECOGNIZED,
      ),
    ).toBe(true);
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.UNVERIFIED,
        CoinVerificationFilterType.RECOGNIZED,
      ),
    ).toBe(false);
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.UNVERIFIED,
        CoinVerificationFilterType.ALL,
      ),
    ).toBe(true);
    expect(
      matchesCoinVerificationFilter(
        VerifiedType.DISABLED,
        CoinVerificationFilterType.NONE,
      ),
    ).toBe(true);
  });
});
