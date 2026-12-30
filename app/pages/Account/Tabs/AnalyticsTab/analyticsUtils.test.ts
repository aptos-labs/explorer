// Covers FEAT-ACCOUNT-015 — Pure aggregation utilities for Top Modules, Top Counterparties, and Gas & Activity
import {describe, expect, it} from "vitest";
import type {AccountHeatmapTransaction} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {
  buildGasAndActivitySeries,
  buildTopCounterpartiesBreakdown,
  buildTopModulesBreakdown,
  formatGasApt,
} from "./analyticsUtils";

const ADDR_A =
  "0x000000000000000000000000000000000000000000000000000000000000000a";
const ADDR_B =
  "0x000000000000000000000000000000000000000000000000000000000000000b";
const ADDR_C =
  "0x000000000000000000000000000000000000000000000000000000000000000c";

describe("FEAT-ACCOUNT-015 — buildTopModulesBreakdown", () => {
  it("groups by contract::module, enriches with knownAddresses/branding, and picks top entry function", () => {
    const txns: AccountHeatmapTransaction[] = [
      {
        version: 10,
        timestampMs: Date.parse("2026-12-29T12:00:00Z"),
        contractAddress: ADDR_A,
        moduleName: "router",
        functionName: "swap_exact_in",
      },
      {
        version: 9,
        timestampMs: Date.parse("2026-12-28T12:00:00Z"),
        contractAddress: ADDR_A,
        moduleName: "router",
        functionName: "swap_exact_in",
      },
      {
        version: 8,
        timestampMs: Date.parse("2026-12-27T12:00:00Z"),
        contractAddress: ADDR_A,
        moduleName: "router",
        functionName: "add_liquidity",
      },
      {
        version: 7,
        timestampMs: Date.parse("2026-12-26T12:00:00Z"),
        contractAddress: ADDR_B,
        moduleName: "bridge",
        functionName: "transfer_tokens",
      },
      {
        version: 6,
        timestampMs: Date.parse("2026-12-25T12:00:00Z"),
        // No contractAddress -> uncategorized
      },
    ];

    const summary = buildTopModulesBreakdown(
      txns,
      {[ADDR_A]: "ThalaSwap"},
      {[ADDR_A]: {icon: "/address-icons/thala.svg"}},
    );

    expect(summary.totalSampledTxns).toBe(5);
    expect(summary.totalCategorizedTxns).toBe(4);
    expect(summary.uniqueContractsCount).toBe(2);
    expect(summary.uniqueModulesCount).toBe(2);
    expect(summary.entries).toHaveLength(2);

    expect(summary.topEntry?.contractAddress).toBe(ADDR_A);
    expect(summary.topEntry?.knownLabel).toBe("ThalaSwap");
    expect(summary.topEntry?.branding?.icon).toBe("/address-icons/thala.svg");
    expect(summary.topEntry?.txCount).toBe(3);
    expect(summary.topEntry?.sharePercent).toBeCloseTo(75, 4);
    expect(summary.topEntry?.topFunction).toBe("swap_exact_in");
    expect(summary.topEntry?.uniqueFunctionsCount).toBe(2);
  });
});

describe("FEAT-ACCOUNT-015 — buildTopCounterpartiesBreakdown", () => {
  it("aggregates incoming, outgoing, and generic interactions and ranks by txCount", () => {
    const txns: AccountHeatmapTransaction[] = [
      {
        version: 20,
        timestampMs: Date.parse("2026-12-29T10:00:00Z"),
        counterparties: [
          {address: ADDR_B, direction: "out"},
          {address: ADDR_C, direction: "interaction"},
        ],
      },
      {
        version: 19,
        timestampMs: Date.parse("2026-12-28T10:00:00Z"),
        counterparties: [{address: ADDR_B, direction: "in"}],
      },
      {
        version: 18,
        timestampMs: Date.parse("2026-12-27T10:00:00Z"),
        counterparties: [{address: ADDR_B, direction: "out"}],
      },
      {
        version: 17,
        timestampMs: Date.parse("2026-12-26T10:00:00Z"),
      },
    ];

    const summary = buildTopCounterpartiesBreakdown(
      txns,
      {[ADDR_B]: "Wormhole Bridge"},
      {},
    );

    expect(summary.uniqueCounterpartiesCount).toBe(2);
    expect(summary.totalIncomingCount).toBe(1);
    expect(summary.totalOutgoingCount).toBe(2);
    expect(summary.topEntry?.address).toBe(ADDR_B);
    expect(summary.topEntry?.knownLabel).toBe("Wormhole Bridge");
    expect(summary.topEntry?.txCount).toBe(3);
    expect(summary.topEntry?.incomingCount).toBe(1);
    expect(summary.topEntry?.outgoingCount).toBe(2);
    expect(summary.topEntry?.sharePercent).toBeCloseTo(75, 4);
  });
});

describe("FEAT-ACCOUNT-015 — buildGasAndActivitySeries", () => {
  const nowMs = Date.parse("2026-12-29T15:00:00Z");

  it("computes daily APT + USD gas and transaction counts across rolling-30 window", () => {
    const txns: AccountHeatmapTransaction[] = [
      {
        version: 100,
        timestampMs: Date.parse("2026-12-29T10:00:00Z"),
        gasFeeOctas: 50_000, // 0.0005 APT
        txGasFeeOctas: 50_000,
      },
      {
        version: 99,
        timestampMs: Date.parse("2026-12-29T08:00:00Z"),
        gasFeeOctas: 150_000, // 0.0015 APT
        txGasFeeOctas: 150_000,
      },
      {
        version: 98,
        timestampMs: Date.parse("2026-12-20T08:00:00Z"),
        gasFeeOctas: 100_000, // 0.001 APT
        txGasFeeOctas: 100_000,
      },
      {
        version: 97,
        timestampMs: Date.parse("2026-01-10T08:00:00Z"), // outside rolling-30
        gasFeeOctas: 999_000,
        txGasFeeOctas: 999_000,
      },
    ];

    const summary = buildGasAndActivitySeries(
      txns,
      "rolling-30",
      "UTC",
      10,
      nowMs,
    );

    expect(summary.totalDays).toBe(30);
    expect(summary.totalTransactions).toBe(3);
    expect(summary.activeDays).toBe(2);
    expect(summary.gasSource).toBe("account");
    expect(summary.totalGasOctas).toBe(300_000);
    expect(summary.totalGasApt).toBeCloseTo(0.003, 8);
    expect(summary.totalGasUsd).toBeCloseTo(0.03, 8);
    expect(summary.avgGasApt).toBeCloseTo(0.001, 8);
    expect(summary.peakGasDay?.dateKey).toBe("2026-12-29");
    expect(summary.peakTxDay?.txCount).toBe(2);
  });

  it("falls back to transaction-level gas for contract accounts that do not pay gas directly", () => {
    const txns: AccountHeatmapTransaction[] = [
      {
        version: 50,
        timestampMs: Date.parse("2026-12-28T10:00:00Z"),
        gasFeeOctas: 0,
        txGasFeeOctas: 200_000,
      },
    ];

    const summary = buildGasAndActivitySeries(
      txns,
      "rolling-90",
      "UTC",
      null,
      nowMs,
    );

    expect(summary.gasSource).toBe("transaction");
    expect(summary.totalGasOctas).toBe(200_000);
    expect(summary.totalGasUsd).toBeNull();
    expect(summary.avgGasUsd).toBeNull();
  });

  it("handles calendar year ranges including leap years", () => {
    const summary = buildGasAndActivitySeries([], "2024", "UTC", 5, nowMs);
    expect(summary.startDateKey).toBe("2024-01-01");
    expect(summary.endDateKey).toBe("2024-12-31");
    expect(summary.totalDays).toBe(366);
  });

  it("formats gas APT with adaptive precision", () => {
    const fmt = (v: number, opts?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat("en-US", opts).format(v);
    expect(formatGasApt(0, fmt)).toBe("0");
    expect(formatGasApt(0.000025, fmt)).toBe("0.000025");
    expect(formatGasApt(0.01234, fmt)).toBe("0.01234");
    expect(formatGasApt(12.3456, fmt)).toBe("12.3456");
  });
});
