import type {AccountHeatmapTransaction} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import {intlLocale} from "../../../../i18n/format";

export type HeatmapRange = "rolling-365" | number;
export type HeatmapIntensityLevel = 0 | 1 | 2 | 3 | 4;

export type HeatmapDayCell = {
  /** Calendar date in `YYYY-MM-DD` format for the active timezone. */
  dateKey: string;
  count: number;
  level: HeatmapIntensityLevel;
  /** False for leading/trailing week-padding cells outside the requested window. */
  inRange: boolean;
  weekIndex: number;
  /** 0 = Sunday .. 6 = Saturday */
  dayOfWeek: number;
};

export type HeatmapMonthLabel = {
  label: string;
  weekIndex: number;
  /** 1-indexed month (1..12) */
  month: number;
};

export type HeatmapLevelBound = {
  level: HeatmapIntensityLevel;
  min: number;
  max: number;
};

export type HeatmapSummary = {
  totalTransactions: number;
  activeDays: number;
  totalDays: number;
  peakDay: {dateKey: string; count: number} | null;
  longestStreak: number;
  currentStreak: number;
  startDateKey: string;
  endDateKey: string;
  earliestSampledDateKey: string | null;
  latestSampledDateKey: string | null;
};

export type HeatmapModel = {
  weeks: HeatmapDayCell[][];
  monthLabels: HeatmapMonthLabel[];
  summary: HeatmapSummary;
  levelBounds: HeatmapLevelBound[];
  availableYears: number[];
  range: HeatmapRange;
};

const MS_PER_DAY = 86_400_000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Format an epoch millisecond timestamp as `YYYY-MM-DD` in the given IANA
 * timeZone (defaults to fast pure UTC path when `timeZone === "UTC"`).
 */
export function formatDateKeyInTimeZone(
  timestampMs: number,
  timeZone: string = "UTC",
): string {
  const date = new Date(timestampMs);
  if (timeZone === "UTC") {
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
  }

  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to UTC if an unsupported timezone identifier is passed
  }

  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseDateKeyUtc(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDaysDateKey(dateKey: string, deltaDays: number): string {
  const ms = parseDateKeyUtc(dateKey).getTime() + deltaDays * MS_PER_DAY;
  return formatDateKeyInTimeZone(ms, "UTC");
}

export function getDayOfWeek(dateKey: string): number {
  return parseDateKeyUtc(dateKey).getUTCDay();
}

export function formatHeatmapDate(
  dateKey: string,
  locale: string,
  style: "full" | "medium" = "medium",
): string {
  const date = parseDateKeyUtc(dateKey);
  if (style === "full") {
    return new Intl.DateTimeFormat(intlLocale(locale), {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(date);
  }
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Return 7 localized short weekday labels ordered Sunday (0) through Saturday (6).
 */
export function getWeekdayLabels(locale: string): string[] {
  // 2026-01-04 is a Sunday
  const sundayMs = Date.UTC(2026, 0, 4);
  const formatter = new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    timeZone: "UTC",
  });
  return Array.from({length: 7}, (_, idx) =>
    formatter.format(new Date(sundayMs + idx * MS_PER_DAY)),
  );
}

/**
 * Compute dynamic 5-bucket intensity scaling (level 0 for 0 txns, levels 1..4
 * scaled to the observed positive daily counts via quantile thresholds).
 */
export function computeIntensityScale(nonZeroCounts: number[]): {
  getLevel: (count: number) => HeatmapIntensityLevel;
  levelBounds: HeatmapLevelBound[];
} {
  if (nonZeroCounts.length === 0) {
    return {
      getLevel: () => 0,
      levelBounds: [
        {level: 0, min: 0, max: 0},
        {level: 1, min: 1, max: 1},
        {level: 2, min: 2, max: 2},
        {level: 3, min: 3, max: 3},
        {level: 4, min: 4, max: 4},
      ],
    };
  }

  const sorted = [...nonZeroCounts].sort((a, b) => a - b);
  const max = sorted[sorted.length - 1];

  if (max === 1) {
    return {
      getLevel: (count) => (count <= 0 ? 0 : 4),
      levelBounds: [
        {level: 0, min: 0, max: 0},
        {level: 1, min: 1, max: 1},
        {level: 2, min: 1, max: 1},
        {level: 3, min: 1, max: 1},
        {level: 4, min: 1, max: 1},
      ],
    };
  }

  if (max <= 4) {
    return {
      getLevel: (count) => {
        if (count <= 0) return 0;
        if (count >= 4) return 4;
        return count as HeatmapIntensityLevel;
      },
      levelBounds: [
        {level: 0, min: 0, max: 0},
        {level: 1, min: 1, max: 1},
        {level: 2, min: 2, max: 2},
        {level: 3, min: 3, max: Math.min(3, max)},
        {level: 4, min: Math.min(4, max), max},
      ],
    };
  }

  const quantile = (q: number) => {
    const idx = Math.min(
      sorted.length - 1,
      Math.max(0, Math.floor((sorted.length - 1) * q)),
    );
    return sorted[idx];
  };

  // Start from quantiles and enforce strictly ascending upper cutoffs across 4 buckets.
  let t1 = Math.max(1, quantile(0.25));
  let t2 = Math.max(t1 + 1, quantile(0.5));
  let t3 = Math.max(t2 + 1, quantile(0.75));

  if (t3 >= max) {
    // Fall back to evenly spaced integer steps when distribution is heavily skewed near max
    t1 = Math.max(1, Math.floor(max * 0.25));
    t2 = Math.max(t1 + 1, Math.floor(max * 0.5));
    t3 = Math.max(t2 + 1, Math.floor(max * 0.75));
    if (t3 >= max) {
      t3 = max - 1;
      t2 = Math.min(t2, t3 - 1);
      t1 = Math.min(t1, t2 - 1);
    }
  }

  const levelBounds: HeatmapLevelBound[] = [
    {level: 0, min: 0, max: 0},
    {level: 1, min: 1, max: t1},
    {level: 2, min: t1 + 1, max: t2},
    {level: 3, min: t2 + 1, max: t3},
    {level: 4, min: t3 + 1, max},
  ];

  const getLevel = (count: number): HeatmapIntensityLevel => {
    if (count <= 0) return 0;
    if (count <= t1) return 1;
    if (count <= t2) return 2;
    if (count <= t3) return 3;
    return 4;
  };

  return {getLevel, levelBounds};
}

export function getAvailableYears(
  transactions: readonly AccountHeatmapTransaction[],
  timeZone: string,
  nowMs: number,
): number[] {
  const currentYear = Number(
    formatDateKeyInTimeZone(nowMs, timeZone).slice(0, 4),
  );
  const years = new Set<number>([currentYear]);
  for (const tx of transactions) {
    const year = Number(
      formatDateKeyInTimeZone(tx.timestampMs, timeZone).slice(0, 4),
    );
    if (Number.isFinite(year) && year >= 2022 && year <= currentYear) {
      years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export type BuildHeatmapModelParams = {
  transactions: readonly AccountHeatmapTransaction[];
  range: HeatmapRange;
  timeZone: string;
  locale: string;
  nowMs?: number;
};

/**
 * Aggregate account transaction timestamps into an Etherscan/GitHub-style
 * calendar heatmap grid (Sun–Sat rows × week columns) with KPI summary stats.
 */
export function buildHeatmapModel({
  transactions,
  range,
  timeZone,
  locale,
  nowMs = Date.now(),
}: BuildHeatmapModelParams): HeatmapModel {
  const todayKey = formatDateKeyInTimeZone(nowMs, timeZone);

  const countsByDate = new Map<string, number>();
  let earliestSampledDateKey: string | null = null;
  let latestSampledDateKey: string | null = null;

  for (const tx of transactions) {
    const key = formatDateKeyInTimeZone(tx.timestampMs, timeZone);
    countsByDate.set(key, (countsByDate.get(key) ?? 0) + 1);
    if (earliestSampledDateKey === null || key < earliestSampledDateKey) {
      earliestSampledDateKey = key;
    }
    if (latestSampledDateKey === null || key > latestSampledDateKey) {
      latestSampledDateKey = key;
    }
  }

  const availableYears = getAvailableYears(transactions, timeZone, nowMs);

  const startDateKey =
    range === "rolling-365" ? addDaysDateKey(todayKey, -364) : `${range}-01-01`;
  const endDateKey = range === "rolling-365" ? todayKey : `${range}-12-31`;

  // Collect daily counts within the active window for scale & KPI calculation
  const inRangeDays: Array<{dateKey: string; count: number}> = [];
  const nonZeroCounts: number[] = [];
  let totalTransactions = 0;
  let activeDays = 0;
  let peakDay: {dateKey: string; count: number} | null = null;
  let longestStreak = 0;
  let runningStreak = 0;

  let cursorKey = startDateKey;
  while (cursorKey <= endDateKey) {
    const count = countsByDate.get(cursorKey) ?? 0;
    inRangeDays.push({dateKey: cursorKey, count});
    if (count > 0) {
      totalTransactions += count;
      activeDays += 1;
      nonZeroCounts.push(count);
      runningStreak += 1;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
      }
      if (
        peakDay === null ||
        count > peakDay.count ||
        (count === peakDay.count && cursorKey > peakDay.dateKey)
      ) {
        peakDay = {dateKey: cursorKey, count};
      }
    } else {
      runningStreak = 0;
    }
    cursorKey = addDaysDateKey(cursorKey, 1);
  }

  // Compute current streak up to min(todayKey, endDateKey).
  // Allow today itself to be 0 if yesterday was active so an ongoing streak
  // isn't prematurely reset before the user's first transaction of the day.
  let currentStreak = 0;
  const streakAnchor = todayKey < endDateKey ? todayKey : endDateKey;
  if (streakAnchor >= startDateKey) {
    let probe = streakAnchor;
    if (
      probe === todayKey &&
      (countsByDate.get(probe) ?? 0) === 0 &&
      addDaysDateKey(probe, -1) >= startDateKey
    ) {
      probe = addDaysDateKey(probe, -1);
    }
    while (probe >= startDateKey && (countsByDate.get(probe) ?? 0) > 0) {
      currentStreak += 1;
      probe = addDaysDateKey(probe, -1);
    }
  }

  const {getLevel, levelBounds} = computeIntensityScale(nonZeroCounts);

  // Align grid to complete Sunday..Saturday weeks
  const startDow = getDayOfWeek(startDateKey);
  const endDow = getDayOfWeek(endDateKey);
  const gridStartKey = addDaysDateKey(startDateKey, -startDow);
  const gridEndKey = addDaysDateKey(endDateKey, 6 - endDow);

  const weeks: HeatmapDayCell[][] = [];
  let currentWeek: HeatmapDayCell[] = [];
  let gridCursor = gridStartKey;
  let weekIndex = 0;

  while (gridCursor <= gridEndKey) {
    const inRange = gridCursor >= startDateKey && gridCursor <= endDateKey;
    const count = inRange ? (countsByDate.get(gridCursor) ?? 0) : 0;
    currentWeek.push({
      dateKey: gridCursor,
      count,
      level: inRange ? getLevel(count) : 0,
      inRange,
      weekIndex,
      dayOfWeek: currentWeek.length,
    });
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
      weekIndex += 1;
    }
    gridCursor = addDaysDateKey(gridCursor, 1);
  }

  // Place localized short month labels on the first week containing each month's
  // earliest in-range day, skipping crowded overlapping labels (< 2 cols apart).
  const monthFormatter = new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short",
    timeZone: "UTC",
  });
  const monthLabels: HeatmapMonthLabel[] = [];
  let lastMonthKey = "";

  for (let w = 0; w < weeks.length; w++) {
    const week = weeks[w];
    // Prefer the 1st of a month if it falls in this week; otherwise take the first in-range day of week 0.
    const firstOfMonth = week.find(
      (cell) => cell.inRange && cell.dateKey.endsWith("-01"),
    );
    const candidate =
      firstOfMonth ?? (w === 0 ? week.find((cell) => cell.inRange) : undefined);
    if (!candidate) continue;

    const monthKey = candidate.dateKey.slice(0, 7);
    if (monthKey === lastMonthKey) continue;
    lastMonthKey = monthKey;

    const prev = monthLabels[monthLabels.length - 1];
    if (prev && w - prev.weekIndex < 2) {
      // Replace the partial leading week label when the next month starts immediately adjacent
      if (prev.weekIndex === 0) {
        monthLabels.pop();
      } else {
        continue;
      }
    }

    const monthNum = Number(candidate.dateKey.slice(5, 7));
    monthLabels.push({
      label: monthFormatter.format(parseDateKeyUtc(candidate.dateKey)),
      weekIndex: w,
      month: monthNum,
    });
  }

  return {
    weeks,
    monthLabels,
    summary: {
      totalTransactions,
      activeDays,
      totalDays: inRangeDays.length,
      peakDay,
      longestStreak,
      currentStreak,
      startDateKey,
      endDateKey,
      earliestSampledDateKey,
      latestSampledDateKey,
    },
    levelBounds,
    availableYears,
    range,
  };
}
