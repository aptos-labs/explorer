// Covers FEAT-ACCOUNT-015 — Account Analytics Transaction Heatmap aggregation & grid model
import {describe, expect, it} from "vitest";
import type {AccountHeatmapTransaction} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {
  addDaysDateKey,
  buildHeatmapModel,
  computeIntensityScale,
  formatDateKeyInTimeZone,
  formatHeatmapDate,
  getAvailableYears,
  getWeekdayLabels,
} from "./heatmapUtils";

function txAt(isoUtc: string, version: number): AccountHeatmapTransaction {
  return {version, timestampMs: Date.parse(isoUtc)};
}

describe("FEAT-ACCOUNT-015 — date & timezone helpers", () => {
  it("formats UTC and non-UTC timezone date keys accurately across day boundaries", () => {
    const ms = Date.parse("2026-12-29T02:30:00Z");
    expect(formatDateKeyInTimeZone(ms, "UTC")).toBe("2026-12-29");
    // America/Los_Angeles is UTC-8 in December → previous day
    expect(formatDateKeyInTimeZone(ms, "America/Los_Angeles")).toBe(
      "2026-12-28",
    );
    // Asia/Tokyo is UTC+9 → same day
    expect(formatDateKeyInTimeZone(ms, "Asia/Tokyo")).toBe("2026-12-29");
  });

  it("falls back to UTC for an invalid timezone name", () => {
    const ms = Date.parse("2026-07-04T12:00:00Z");
    expect(formatDateKeyInTimeZone(ms, "Invalid/Zone")).toBe("2026-07-04");
  });

  it("adds days across leap years accurately", () => {
    expect(addDaysDateKey("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysDateKey("2024-02-29", 1)).toBe("2024-03-01");
    expect(addDaysDateKey("2025-02-28", 1)).toBe("2025-03-01");
  });

  it("produces 7 localized weekday labels and formats dates cleanly", () => {
    const labels = getWeekdayLabels("en");
    expect(labels).toHaveLength(7);
    expect(labels[0]).toMatch(/Sun/i);
    expect(labels[1]).toMatch(/Mon/i);
    expect(formatHeatmapDate("2026-12-29", "en", "medium")).toContain("2026");
    expect(formatHeatmapDate("2026-12-29", "en", "full")).toContain("Tue");
  });
});

describe("FEAT-ACCOUNT-015 — computeIntensityScale", () => {
  it("returns level 0 for empty counts", () => {
    const scale = computeIntensityScale([]);
    expect(scale.getLevel(0)).toBe(0);
    expect(scale.getLevel(5)).toBe(0);
  });

  it("maps max=1 active days to level 4", () => {
    const scale = computeIntensityScale([1, 1, 1]);
    expect(scale.getLevel(0)).toBe(0);
    expect(scale.getLevel(1)).toBe(4);
  });

  it("maps small max <= 4 directly to discrete levels", () => {
    const scale = computeIntensityScale([1, 2, 3, 4]);
    expect(scale.getLevel(0)).toBe(0);
    expect(scale.getLevel(1)).toBe(1);
    expect(scale.getLevel(2)).toBe(2);
    expect(scale.getLevel(3)).toBe(3);
    expect(scale.getLevel(4)).toBe(4);
  });

  it("computes strictly ascending quantile buckets for wider distributions", () => {
    const counts = [1, 2, 3, 5, 8, 12, 20, 40, 100];
    const scale = computeIntensityScale(counts);
    expect(scale.getLevel(0)).toBe(0);
    expect(scale.getLevel(1)).toBe(1);
    expect(scale.getLevel(100)).toBe(4);
    for (let i = 1; i < scale.levelBounds.length; i++) {
      expect(scale.levelBounds[i].min).toBeGreaterThanOrEqual(
        scale.levelBounds[i - 1].max,
      );
      expect(scale.levelBounds[i].max).toBeGreaterThanOrEqual(
        scale.levelBounds[i].min,
      );
    }
  });

  it("handles skewed distributions clustered at the maximum without collapsing buckets", () => {
    const counts = [50, 50, 50, 50, 50];
    const scale = computeIntensityScale(counts);
    expect(scale.getLevel(50)).toBe(4);
    expect(scale.getLevel(1)).toBe(1);
  });
});

describe("FEAT-ACCOUNT-015 — buildHeatmapModel", () => {
  const nowMs = Date.parse("2026-12-29T15:00:00Z");

  it("builds a rolling 365-day calendar grid with Sunday..Saturday aligned weeks", () => {
    const txs = [
      txAt("2026-12-29T10:00:00Z", 10),
      txAt("2026-12-29T11:00:00Z", 11),
      txAt("2026-12-28T09:00:00Z", 9),
      txAt("2026-12-27T08:00:00Z", 8),
      txAt("2026-06-15T12:00:00Z", 5),
      txAt("2026-06-15T13:00:00Z", 6),
      txAt("2026-06-15T14:00:00Z", 7),
    ];

    const model = buildHeatmapModel({
      transactions: txs,
      range: "rolling-365",
      timeZone: "UTC",
      locale: "en",
      nowMs,
    });

    expect(model.summary.startDateKey).toBe("2025-12-30");
    expect(model.summary.endDateKey).toBe("2026-12-29");
    expect(model.summary.totalDays).toBe(365);
    expect(model.summary.totalTransactions).toBe(7);
    expect(model.summary.activeDays).toBe(4);
    expect(model.summary.peakDay).toEqual({dateKey: "2026-06-15", count: 3});
    expect(model.summary.longestStreak).toBe(3);
    expect(model.summary.currentStreak).toBe(3);
    expect(model.summary.earliestSampledDateKey).toBe("2026-06-15");
    expect(model.summary.latestSampledDateKey).toBe("2026-12-29");

    // Every week column has exactly 7 days (Sun..Sat)
    expect(model.weeks.length).toBeGreaterThanOrEqual(52);
    for (const week of model.weeks) {
      expect(week).toHaveLength(7);
    }

    // Total in-range cells equals exactly 365
    const inRangeCells = model.weeks.flat().filter((c) => c.inRange);
    expect(inRangeCells).toHaveLength(365);

    // Month labels cover the span without overlapping indices
    expect(model.monthLabels.length).toBeGreaterThanOrEqual(11);
    for (let i = 1; i < model.monthLabels.length; i++) {
      expect(
        model.monthLabels[i].weekIndex - model.monthLabels[i - 1].weekIndex,
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it("keeps ongoing current streak alive when today has 0 txns but yesterday was active", () => {
    const txs = [
      txAt("2026-12-28T23:00:00Z", 2),
      txAt("2026-12-27T12:00:00Z", 1),
    ];

    const model = buildHeatmapModel({
      transactions: txs,
      range: "rolling-365",
      timeZone: "UTC",
      locale: "en",
      nowMs,
    });

    expect(model.summary.currentStreak).toBe(2);
    expect(model.summary.longestStreak).toBe(2);
  });

  it("supports specific calendar years including leap year 2024 (366 days)", () => {
    const txs = [
      txAt("2024-02-29T12:00:00Z", 1),
      txAt("2026-12-01T12:00:00Z", 2),
    ];

    const model = buildHeatmapModel({
      transactions: txs,
      range: 2024,
      timeZone: "UTC",
      locale: "en",
      nowMs,
    });

    expect(model.summary.startDateKey).toBe("2024-01-01");
    expect(model.summary.endDateKey).toBe("2024-12-31");
    expect(model.summary.totalDays).toBe(366);
    expect(model.summary.totalTransactions).toBe(1);
    expect(model.summary.activeDays).toBe(1);
    expect(model.summary.peakDay).toEqual({dateKey: "2024-02-29", count: 1});
    expect(model.availableYears).toEqual([2026, 2024]);
  });

  it("shifts daily buckets according to the requested timezone", () => {
    // 01:00 UTC on Dec 29 is 17:00 on Dec 28 in America/Los_Angeles
    const txs = [txAt("2026-12-29T01:00:00Z", 1)];

    const utcModel = buildHeatmapModel({
      transactions: txs,
      range: 2026,
      timeZone: "UTC",
      locale: "en",
      nowMs,
    });
    const laModel = buildHeatmapModel({
      transactions: txs,
      range: 2026,
      timeZone: "America/Los_Angeles",
      locale: "en",
      nowMs,
    });

    expect(utcModel.summary.peakDay?.dateKey).toBe("2026-12-29");
    expect(laModel.summary.peakDay?.dateKey).toBe("2026-12-28");
  });

  it("returns available years sorted descending and always includes current year", () => {
    expect(getAvailableYears([], "UTC", nowMs)).toEqual([2026]);
    expect(
      getAvailableYears(
        [txAt("2023-05-01T00:00:00Z", 1), txAt("2025-08-01T00:00:00Z", 2)],
        "UTC",
        nowMs,
      ),
    ).toEqual([2026, 2025, 2023]);
  });
});
