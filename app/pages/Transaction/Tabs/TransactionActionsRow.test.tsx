/** @vitest-environment jsdom */
// Covers FEAT-TXN-002 / FEAT-TXN-009 — GOAT buyback overview actions.
import {cleanup, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import type {Types} from "~/types/aptos";
import fixture from "../__fixtures__/goat-buyback-8280327931.json";

vi.mock("../../../api/hooks/useGetCoinList", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../api/hooks/useGetCoinList")
  >()),
  useGetCoinList: () => ({data: {data: []}}),
}));

vi.mock("../../../api/hooks/useGetAssetMetadata", () => ({
  useGetAssetMetadata: () => ({data: {decimals: 8}}),
}));

vi.mock("../../../global-config/GlobalConfig", () => ({
  useNetworkName: () => "mainnet",
}));

vi.mock("../../../components/HashButton", () => ({
  default: ({hash}: {hash: string}) => <span>{hash}</span>,
  HashType: {
    ACCOUNT: "account",
    OBJECT: "object",
    COIN: "coin",
    FUNGIBLE_ASSET: "fungible_asset",
    TRANSACTION: "transaction",
    OTHERS: "others",
  },
}));

import {TransactionActionsRow} from "./UserTransactionOverviewTab";

afterEach(cleanup);

describe("FEAT-TXN-002 — GOAT buyback overview", () => {
  it("shows two fee collections, the swap and exactly one burn in event order", () => {
    const {container} = render(
      <TransactionActionsRow
        transaction={fixture as Types.Transaction_UserTransaction}
      />,
    );
    expect(screen.getAllByText(/Claim Fees/)).toHaveLength(2);
    expect(screen.getAllByText(/Swapped/)).toHaveLength(1);
    expect(screen.getAllByText(/Burned/)).toHaveLength(1);
    expect(screen.getByText("254,150.53441652 GOAT")).toBeTruthy();
    expect(screen.getByText("127,182.26502622")).toBeTruthy();
    expect(screen.getByText("3,099.53637123")).toBeTruthy();
    expect(screen.getByText("123,868.73301907")).toBeTruthy();
    const text = container.textContent ?? "";
    expect(text.indexOf("Claim Fees")).toBeLessThan(text.indexOf("Swapped"));
    expect(text.indexOf("Swapped")).toBeLessThan(text.indexOf("Burned"));
  });

  it("does not add a burn or collection to a failed transaction", () => {
    render(
      <TransactionActionsRow
        transaction={
          {...fixture, success: false} as Types.Transaction_UserTransaction
        }
      />,
    );
    expect(screen.queryByText(/Burned/)).toBeNull();
    expect(screen.queryByText(/Claim Fees/)).toBeNull();
  });

  it("does not turn the withdrawal into a burn if GoatBurned is absent", () => {
    render(
      <TransactionActionsRow
        transaction={
          {
            ...fixture,
            events: fixture.events.filter(
              (e) => !e.type.endsWith("::GoatBurned"),
            ),
          } as Types.Transaction_UserTransaction
        }
      />,
    );
    expect(screen.queryByText(/Burned/)).toBeNull();
    expect(screen.getAllByText(/Claim Fees/)).toHaveLength(2);
    expect(screen.getAllByText(/Swapped/)).toHaveLength(1);
  });
});
