export const accountAnalytics = {
  subTabs: {
    heatmap: "Transaction Heatmap",
  },
  subTabsAriaLabel: "Account analytics sections",
  heatmap: {
    title: "Transaction Heatmap",
    subtitle: "{start} – {end} · {timeZone}",
    rangeAriaLabel: "Select time range",
    rolling365: "Last 365 Days",
    gridAriaLabel: "Daily transaction activity heatmap",
    kpi: {
      transactions: "Transactions",
      transactionsTooltip:
        "Transactions recorded in the selected window from the sampled account history.",
      activeDays: "Active Days",
      activeDaysValue: "{active} / {total}",
      activeDaysTooltip:
        "Calendar days with at least one transaction in the selected window.",
      peakDay: "Peak Day",
      peakDayTooltip:
        "Highest single-day transaction count in the selected window ({date}).",
      peakDayEmptyTooltip: "No transactions in the selected window.",
      longestStreak: "Longest Streak",
      streakDaysOne: "{count} day",
      streakDaysMany: "{count} days",
      streakTooltip:
        "Longest consecutive run of active days in this window. Current streak: {current}.",
    },
    cell: {
      noTxns: "No transactions",
      oneTxn: "{count} transaction",
      manyTxns: "{count} transactions",
      ariaLabel: "{date}: {activity}",
    },
    legend: {
      less: "Less",
      more: "More",
      levelZero: "0 transactions",
      levelSingle: "{count} transactions",
      levelRange: "{min}–{max} transactions",
    },
    inspectHint: "Hover or focus a day to inspect transaction count",
    selectedDay: "{date} — {activity}",
    truncatedNotice:
      "Showing the most recent {count} transactions ({start} – {end}). Older activity beyond this sample is not included.",
    partialErrorNotice:
      "Showing {count} recent transactions ({start} – {end}). Additional history could not be loaded right now.",
    emptyTitle: "No transaction activity",
    emptyDescription:
      "This account has no indexed user transactions to display on the heatmap.",
    unsupportedTitle: "Indexer unavailable on this network",
    unsupportedDescription:
      "Account analytics requires the Aptos Indexer GraphQL API, which is not enabled for this network.",
    errorTitle: "Unable to load transaction heatmap",
    errorDescription:
      "The indexer request failed or was rate-limited. Try again in a moment.",
  },
} as const;
