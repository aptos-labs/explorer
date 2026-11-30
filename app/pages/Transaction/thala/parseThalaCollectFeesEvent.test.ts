// Covers FEAT-TXN-009 — Thala CL fee collection actions.
import {describe, expect, it} from "vitest";
import type {Types} from "~/types/aptos";
import fixture from "../__fixtures__/goat-buyback-8280327931.json";
import {parseThalaCollectFeesEvent} from "./parseThalaCollectFeesEvent";

const changes = fixture.changes as Types.WriteSetChange[];
const event = fixture.events.find((e) =>
  e.type.endsWith("::pool::CollectFeesEvent"),
)!;

describe("FEAT-TXN-009 — Thala fee collections", () => {
  it("shows both nonzero positions without counting accruals or custom fee events", () => {
    const actions = fixture.events.flatMap(
      (e) => parseThalaCollectFeesEvent(e, changes) ?? [],
    );
    expect(actions).toHaveLength(2);
    expect(
      actions.map((a) => a.assetData.map((asset) => asset.amount)),
    ).toEqual([
      ["6994918", "309953637123"],
      ["279542352", "12386873301907"],
    ]);
    expect(actions[0].assetData.map((a) => a.asset)).toEqual([
      "0xa",
      "0xa4a357a4bc6a3719c8bb669ccbafbe89f7f9bcc42a2949282952e34760a74777",
    ]);
    expect(actions[0].actionType).toBe("claim fees");
  });

  it("resolves assets from the matching pool without a swap event", () => {
    const otherPool = {
      ...structuredClone(fixture.changes[0]),
      type: "write_resource" as const,
    };
    otherPool.address = "0x123";
    otherPool.data.data.metadata_0.inner = "0xabc";
    const action = parseThalaCollectFeesEvent(event, [otherPool, ...changes]);
    expect(action?.assetData[0].asset).toBe("0xa");
  });

  it("accepts padded publisher addresses", () => {
    const padded = {...event, type: event.type.replace("0x75", "0x075")};
    expect(parseThalaCollectFeesEvent(padded, changes)).toEqual(
      parseThalaCollectFeesEvent(event, changes),
    );
  });

  it("preserves large amounts and suppresses a zero side", () => {
    const large = {
      ...event,
      data: {...event.data, amount_0: "0", amount_1: "18446744073709551615"},
    };
    expect(parseThalaCollectFeesEvent(large, changes)?.assetData).toEqual([
      {
        asset:
          "0xa4a357a4bc6a3719c8bb669ccbafbe89f7f9bcc42a2949282952e34760a74777",
        amount: "18446744073709551615",
      },
    ]);
  });

  it("does not guess assets when the pool resource is missing or from another module", () => {
    expect(parseThalaCollectFeesEvent(event, [])).toBeUndefined();
    const wrongType = {
      ...structuredClone(fixture.changes[0]),
      type: "write_resource" as const,
    };
    wrongType.data.type = "0x123::pool::Pool";
    expect(parseThalaCollectFeesEvent(event, [wrongType])).toBeUndefined();
  });

  it.each([null, undefined, "-1", "1.2", 123, "18446744073709551616"])(
    "ignores invalid amount %s",
    (amount_0) => {
      expect(
        parseThalaCollectFeesEvent(
          {...event, data: {...event.data, amount_0}},
          changes,
        ),
      ).toBeUndefined();
    },
  );

  it("ignores identically named events from another publisher", () => {
    expect(
      parseThalaCollectFeesEvent(
        {...event, type: "0x123::pool::CollectFeesEvent"},
        changes,
      ),
    ).toBeUndefined();
  });
});
