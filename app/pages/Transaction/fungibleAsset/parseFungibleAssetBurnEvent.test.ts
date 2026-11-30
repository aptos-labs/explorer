// Covers FEAT-TXN-009 — Explicit fungible-asset burn events.
import {describe, expect, it} from "vitest";
import type {Types} from "~/types/aptos";
import fixture from "../__fixtures__/goat-buyback-8280327931.json";
import {parseFungibleAssetBurnEvent} from "./parseFungibleAssetBurnEvent";

const burnEvent = fixture.events.find((e) =>
  e.type.endsWith("::buyback::GoatBurned"),
)!;

describe("FEAT-TXN-009 — Fungible-asset burns", () => {
  it("recognises the exact GOAT burn once, independently of the withdrawal", () => {
    const burns = fixture.events.flatMap(
      (event) => parseFungibleAssetBurnEvent(event, "mainnet") ?? [],
    );
    expect(burns).toEqual([
      {
        actionType: "fungible asset burn",
        asset:
          "0xa4a357a4bc6a3719c8bb669ccbafbe89f7f9bcc42a2949282952e34760a74777",
        amount: "25415053441652",
        decimals: 8,
        symbol: "GOAT",
      },
    ]);
  });

  it("keeps u64 amounts above Number.MAX_SAFE_INTEGER exact", () => {
    const event = {...burnEvent, data: {amount: "18446744073709551615"}};
    expect(parseFungibleAssetBurnEvent(event, "mainnet")?.amount).toBe(
      "18446744073709551615",
    );
  });

  it.each(["testnet", "devnet", "local"])(
    "does not identify the mainnet deployment on %s",
    (network) => {
      expect(parseFungibleAssetBurnEvent(burnEvent, network)).toBeUndefined();
    },
  );

  it.each([
    "0x123::buyback::GoatBurned",
    burnEvent.type.replace("::buyback::", "::unrelated::"),
    `${burnEvent.type}Fake`,
    `${burnEvent.type}<0x1::aptos_coin::AptosCoin>`,
    "0x1::fungible_asset::Withdraw",
    "0x123::oft_core::OftSent",
  ])("does not treat %s as a known burn", (type) => {
    expect(
      parseFungibleAssetBurnEvent({...burnEvent, type}, "mainnet"),
    ).toBeUndefined();
  });

  it.each([
    undefined,
    null,
    123,
    "",
    "0",
    "-1",
    "1.2",
    "1e8",
    "18446744073709551616",
  ])("ignores invalid or zero amount %s", (amount) => {
    const event: Types.Event = {...burnEvent, data: {amount}};
    expect(parseFungibleAssetBurnEvent(event, "mainnet")).toBeUndefined();
  });
});
