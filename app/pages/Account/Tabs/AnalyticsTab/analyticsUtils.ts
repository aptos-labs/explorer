import type {AccountHeatmapTransaction} from "../../../../api/hooks/useGetAccountTransactionHeatmap";
import type {KnownAddressBranding} from "../../../../data/knownAddressBranding";
import {
  addDaysDateKey,
  formatDateKeyInTimeZone,
  getAvailableYears,
  parseDateKeyUtc,
} from "./heatmapUtils";

const OCTAS_PER_APT = 1e8;

export type TopModuleEntry = {
  /** Unique key: `${contractAddress}::${moduleName}` (or `${contractAddress}` if module missing). */
  key: string;
  contractAddress: string;
  moduleName: string | null;
  /** Human-readable label from `knownAddresses`, if available. */
  knownLabel: string | undefined;
  /** Optional branding icon + metadata from `knownAddressBranding`. */
  branding: KnownAddressBranding | undefined;
  txCount: number;
  /** Share of categorized transactions (0..100). */
  sharePercent: number;
  /** Most frequently called entry function on this module. */
  topFunction: string | null;
  topFunctionCount: number;
  /** Distinct entry functions called on this module. */
  uniqueFunctionsCount: number;
  lastSeenMs: number;
};

export type TopModulesSummary = {
  entries: TopModuleEntry[];
  totalCategorizedTxns: number;
  totalSampledTxns: number;
  uniqueContractsCount: number;
  uniqueModulesCount: number;
  topEntry: TopModuleEntry | null;
};

export function buildTopModulesBreakdown(
  transactions: readonly AccountHeatmapTransaction[],
  knownAddresses: Record<string, string>,
  knownAddressBranding: Record<string, KnownAddressBranding>,
  limit = 25,
): TopModulesSummary {
  const uniqueContracts = new Set<string>();
  const byModule = new Map<
    string,
    {
      contractAddress: string;
      moduleName: string | null;
      txCount: number;
      fnCounts: Map<string, number>;
      lastSeenMs: number;
    }
  >();

  let totalCategorizedTxns = 0;

  for (const tx of transactions) {
    if (!tx.contractAddress) continue;
    totalCategorizedTxns += 1;
    uniqueContracts.add(tx.contractAddress);

    const moduleName = tx.moduleName ?? null;
    const key = moduleName
      ? `${tx.contractAddress}::${moduleName}`
      : tx.contractAddress;

    let bucket = byModule.get(key);
    if (!bucket) {
      bucket = {
        contractAddress: tx.contractAddress,
        moduleName,
        txCount: 0,
        fnCounts: new Map<string, number>(),
        lastSeenMs: tx.timestampMs,
      };
      byModule.set(key, bucket);
    }

    bucket.txCount += 1;
    if (tx.timestampMs > bucket.lastSeenMs) {
      bucket.lastSeenMs = tx.timestampMs;
    }
    if (tx.functionName) {
      bucket.fnCounts.set(
        tx.functionName,
        (bucket.fnCounts.get(tx.functionName) ?? 0) + 1,
      );
    }
  }

  const allEntries: TopModuleEntry[] = [];
  for (const [key, bucket] of byModule.entries()) {
    let topFunction: string | null = null;
    let topFunctionCount = 0;
    for (const [fnName, count] of bucket.fnCounts.entries()) {
      if (
        count > topFunctionCount ||
        (count === topFunctionCount &&
          topFunction !== null &&
          fnName < topFunction)
      ) {
        topFunction = fnName;
        topFunctionCount = count;
      }
    }

    const sharePercent =
      totalCategorizedTxns > 0
        ? (bucket.txCount / totalCategorizedTxns) * 100
        : 0;

    allEntries.push({
      key,
      contractAddress: bucket.contractAddress,
      moduleName: bucket.moduleName,
      knownLabel: knownAddresses[bucket.contractAddress],
      branding: knownAddressBranding[bucket.contractAddress],
      txCount: bucket.txCount,
      sharePercent,
      topFunction,
      topFunctionCount,
      uniqueFunctionsCount: bucket.fnCounts.size,
      lastSeenMs: bucket.lastSeenMs,
    });
  }

  allEntries.sort((a, b) => {
    if (b.txCount !== a.txCount) return b.txCount - a.txCount;
    if (b.lastSeenMs !== a.lastSeenMs) return b.lastSeenMs - a.lastSeenMs;
    return a.key.localeCompare(b.key);
  });

  const entries = allEntries.slice(0, limit);

  return {
    entries,
    totalCategorizedTxns,
    totalSampledTxns: transactions.length,
    uniqueContractsCount: uniqueContracts.size,
    uniqueModulesCount: byModule.size,
    topEntry: entries[0] ?? null,
  };
}

export type TopCounterpartyEntry = {
  address: string;
  knownLabel: string | undefined;
  branding: KnownAddressBranding | undefined;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  interactionCount: number;
  sharePercent: number;
  lastSeenMs: number;
};

export type TopCounterpartiesSummary = {
  entries: TopCounterpartyEntry[];
  uniqueCounterpartiesCount: number;
  totalInteractionsCount: number;
  totalIncomingCount: number;
  totalOutgoingCount: number;
  topEntry: TopCounterpartyEntry | null;
};

export function buildTopCounterpartiesBreakdown(
  transactions: readonly AccountHeatmapTransaction[],
  knownAddresses: Record<string, string>,
  knownAddressBranding: Record<string, KnownAddressBranding>,
  limit = 25,
): TopCounterpartiesSummary {
  const byAddr = new Map<
    string,
    {
      txCount: number;
      incomingCount: number;
      outgoingCount: number;
      interactionCount: number;
      lastSeenMs: number;
    }
  >();

  let totalInteractionsCount = 0;
  let totalIncomingCount = 0;
  let totalOutgoingCount = 0;

  for (const tx of transactions) {
    if (!tx.counterparties || tx.counterparties.length === 0) continue;

    for (const cp of tx.counterparties) {
      let bucket = byAddr.get(cp.address);
      if (!bucket) {
        bucket = {
          txCount: 0,
          incomingCount: 0,
          outgoingCount: 0,
          interactionCount: 0,
          lastSeenMs: tx.timestampMs,
        };
        byAddr.set(cp.address, bucket);
      }

      bucket.txCount += 1;
      totalInteractionsCount += 1;
      if (cp.direction === "in") {
        bucket.incomingCount += 1;
        totalIncomingCount += 1;
      } else if (cp.direction === "out") {
        bucket.outgoingCount += 1;
        totalOutgoingCount += 1;
      } else {
        bucket.interactionCount += 1;
      }
      if (tx.timestampMs > bucket.lastSeenMs) {
        bucket.lastSeenMs = tx.timestampMs;
      }
    }
  }

  const denominator =
    transactions.length > 0 ? transactions.length : totalInteractionsCount;

  const allEntries: TopCounterpartyEntry[] = [];
  for (const [address, bucket] of byAddr.entries()) {
    allEntries.push({
      address,
      knownLabel: knownAddresses[address],
      branding: knownAddressBranding[address],
      txCount: bucket.txCount,
      incomingCount: bucket.incomingCount,
      outgoingCount: bucket.outgoingCount,
      interactionCount: bucket.interactionCount,
      sharePercent: denominator > 0 ? (bucket.txCount / denominator) * 100 : 0,
      lastSeenMs: bucket.lastSeenMs,
    });
  }

  allEntries.sort((a, b) => {
    if (b.txCount !== a.txCount) return b.txCount - a.txCount;
    if (b.lastSeenMs !== a.lastSeenMs) return b.lastSeenMs - a.lastSeenMs;
    return a.address.localeCompare(b.address);
  });

  const entries = allEntries.slice(0, limit);

  return {
    entries,
    uniqueCounterpartiesCount: byAddr.size,
    totalInteractionsCount,
    totalIncomingCount,
    totalOutgoingCount,
    topEntry: entries[0] ?? null,
  };
}

export type GasActivityRange =
  | "rolling-30"
  | "rolling-90"
  | "rolling-365"
  | `${number}`;

export type DailyGasActivityPoint = {
  dateKey: string;
  txCount: number;
  gasOctas: number;
  gasApt: number;
  gasUsd: number | null;
};

export type GasActivitySource = "account" | "transaction";

export type GasAndActivitySummary = {
  range: GasActivityRange;
  startDateKey: string;
  endDateKey: string;
  points: DailyGasActivityPoint[];
  totalTransactions: number;
  activeDays: number;
  totalDays: number;
  totalGasOctas: number;
  totalGasApt: number;
  totalGasUsd: number | null;
  avgGasOctas: number;
  avgGasApt: number;
  avgGasUsd: number | null;
  peakGasDay: DailyGasActivityPoint | null;
  peakTxDay: DailyGasActivityPoint | null;
  /** Whether gas reflects fees paid directly by this account or total tx gas (e.g. for receiver/contract accounts). */
  gasSource: GasActivitySource;
  availableYears: number[];
};

function resolveGasRangeBounds(
  range: GasActivityRange,
  timeZone: string,
  nowMs: number,
): {startDateKey: string; endDateKey: string} {
  if (
    range === "rolling-30" ||
    range === "rolling-90" ||
    range === "rolling-365"
  ) {
    const days =
      range === "rolling-30" ? 30 : range === "rolling-90" ? 90 : 365;
    const endDateKey = formatDateKeyInTimeZone(nowMs, timeZone);
    const startDateKey = addDaysDateKey(endDateKey, -(days - 1));
    return {startDateKey, endDateKey};
  }

  const year = Number(range);
  if (Number.isInteger(year) && year >= 2000 && year <= 9999) {
    return {
      startDateKey: `${year}-01-01`,
      endDateKey: `${year}-12-31`,
    };
  }

  return resolveGasRangeBounds("rolling-90", timeZone, nowMs);
}

export function buildGasAndActivitySeries(
  transactions: readonly AccountHeatmapTransaction[],
  range: GasActivityRange,
  timeZone: string = "UTC",
  aptPriceUsd: number | null,
  nowMs: number = Date.now(),
): GasAndActivitySummary {
  const {startDateKey, endDateKey} = resolveGasRangeBounds(
    range,
    timeZone,
    nowMs,
  );
  const availableYears = getAvailableYears(transactions, timeZone, nowMs);

  const txByDay = new Map<string, number>();
  const accountGasByDay = new Map<string, number>();
  const txGasByDay = new Map<string, number>();

  let totalAccountGasWindow = 0;
  let totalTxGasWindow = 0;

  for (const tx of transactions) {
    const dateKey = formatDateKeyInTimeZone(tx.timestampMs, timeZone);
    if (dateKey < startDateKey || dateKey > endDateKey) continue;

    txByDay.set(dateKey, (txByDay.get(dateKey) ?? 0) + 1);

    const accGas = tx.gasFeeOctas ?? 0;
    const allGas = tx.txGasFeeOctas ?? accGas;
    if (accGas > 0) {
      accountGasByDay.set(
        dateKey,
        (accountGasByDay.get(dateKey) ?? 0) + accGas,
      );
      totalAccountGasWindow += accGas;
    }
    if (allGas > 0) {
      txGasByDay.set(dateKey, (txGasByDay.get(dateKey) ?? 0) + allGas);
      totalTxGasWindow += allGas;
    }
  }

  const gasSource: GasActivitySource =
    totalAccountGasWindow > 0 || totalTxGasWindow === 0
      ? "account"
      : "transaction";
  const gasMap = gasSource === "account" ? accountGasByDay : txGasByDay;
  const hasValidPrice =
    aptPriceUsd !== null && Number.isFinite(aptPriceUsd) && aptPriceUsd > 0;

  const startUtc = parseDateKeyUtc(startDateKey);
  const endUtc = parseDateKeyUtc(endDateKey);
  const totalDays =
    Math.round((endUtc.getTime() - startUtc.getTime()) / 86_400_000) + 1;

  const points: DailyGasActivityPoint[] = [];
  let totalTransactions = 0;
  let activeDays = 0;
  let totalGasOctas = 0;
  let peakGasDay: DailyGasActivityPoint | null = null;
  let peakTxDay: DailyGasActivityPoint | null = null;

  for (let i = 0; i < totalDays; i++) {
    const dateKey = addDaysDateKey(startDateKey, i);
    const txCount = txByDay.get(dateKey) ?? 0;
    const gasOctas = gasMap.get(dateKey) ?? 0;
    const gasApt = gasOctas / OCTAS_PER_APT;
    const gasUsd = hasValidPrice ? gasApt * aptPriceUsd : null;

    const point: DailyGasActivityPoint = {
      dateKey,
      txCount,
      gasOctas,
      gasApt,
      gasUsd,
    };
    points.push(point);

    totalTransactions += txCount;
    totalGasOctas += gasOctas;
    if (txCount > 0) {
      activeDays += 1;
      if (!peakTxDay || txCount > peakTxDay.txCount) {
        peakTxDay = point;
      }
    }
    if (gasOctas > 0 && (!peakGasDay || gasOctas > peakGasDay.gasOctas)) {
      peakGasDay = point;
    }
  }

  const totalGasApt = totalGasOctas / OCTAS_PER_APT;
  const totalGasUsd = hasValidPrice ? totalGasApt * aptPriceUsd : null;
  const avgGasOctas =
    totalTransactions > 0 ? totalGasOctas / totalTransactions : 0;
  const avgGasApt = avgGasOctas / OCTAS_PER_APT;
  const avgGasUsd = hasValidPrice ? avgGasApt * aptPriceUsd : null;

  return {
    range,
    startDateKey,
    endDateKey,
    points,
    totalTransactions,
    activeDays,
    totalDays,
    totalGasOctas,
    totalGasApt,
    totalGasUsd,
    avgGasOctas,
    avgGasApt,
    avgGasUsd,
    peakGasDay,
    peakTxDay,
    gasSource,
    availableYears,
  };
}

/**
 * Format an APT gas amount cleanly with adaptive precision (so tiny 0.00025 APT fees
 * remain readable while larger totals stay concise).
 */
export function formatGasApt(
  gasApt: number,
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string,
): string {
  if (gasApt === 0) return "0";
  if (gasApt < 0.0001) {
    return formatNumber(gasApt, {
      minimumFractionDigits: 6,
      maximumFractionDigits: 6,
    });
  }
  if (gasApt < 1) {
    return formatNumber(gasApt, {
      minimumFractionDigits: 4,
      maximumFractionDigits: 5,
    });
  }
  return formatNumber(gasApt, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/**
 * Compute oldest and newest date keys across a sampled transaction array.
 */
export function getSampledDateBounds(
  transactions: readonly AccountHeatmapTransaction[],
  timeZone: string = "UTC",
): {oldestDateKey: string; newestDateKey: string} | null {
  if (transactions.length === 0) return null;
  let minMs = Number.POSITIVE_INFINITY;
  let maxMs = Number.NEGATIVE_INFINITY;
  for (const tx of transactions) {
    if (tx.timestampMs < minMs) minMs = tx.timestampMs;
    if (tx.timestampMs > maxMs) maxMs = tx.timestampMs;
  }
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) return null;
  return {
    oldestDateKey: formatDateKeyInTimeZone(minMs, timeZone),
    newestDateKey: formatDateKeyInTimeZone(maxMs, timeZone),
  };
}
