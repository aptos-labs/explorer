export const accountAnalytics = {
  subTabs: {
    heatmap: "Transaction Heatmap",
    modules: "Top Modules / dApps",
    counterparties: "Top Counterparties",
    gas: "Gas & Activity",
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
    loadOlderHistory: "Load older history",
    loadingOlderHistory: "Loading older history...",
    emptyTitle: "No transaction activity",
    emptyDescription:
      "This account has no indexed user transactions to display on the heatmap.",
    systemOnlyDescription:
      "The {count} most recent indexed records for this account are non-user transactions (such as validator or system transactions).",
    unsupportedTitle: "Indexer unavailable on this network",
    unsupportedDescription:
      "Account analytics requires the Aptos Indexer GraphQL API, which is not enabled for this network.",
    errorTitle: "Unable to load transaction heatmap",
    errorDescription:
      "The indexer request failed or was rate-limited. Try again in a moment.",
  },
  modules: {
    title: "Top Modules & dApps",
    subtitle:
      "Most called smart contracts across {count} categorized transactions",
    tableAriaLabel: "Top modules and dApps table",
    kpi: {
      uniqueContracts: "Contracts / dApps",
      uniqueContractsTooltip:
        "Distinct contract addresses invoked in the sampled transactions.",
      uniqueModules: "Unique Modules",
      uniqueModulesTooltip:
        "Distinct Move modules called across the sampled transactions.",
      topModule: "Top Module / dApp",
      topModuleTooltip:
        "{count} transactions ({share}% of categorized activity).",
      categorizedTxns: "Categorized Txns",
      categorizedTxnsTooltip:
        "Sampled user transactions with a recorded entry function.",
    },
    columns: {
      contract: "Contract / dApp",
      module: "Module",
      topFunction: "Top Function",
      transactions: "Txns",
      share: "Share",
    },
    emptyTitle: "No module interactions found",
    emptyDescription:
      "No entry-function module calls were found in the sampled transactions.",
    errorTitle: "Unable to load module analytics",
  },
  counterparties: {
    title: "Top Counterparties",
    subtitle:
      "Most frequently interacted addresses across {count} sampled transactions",
    tableAriaLabel: "Top counterparties table",
    kpi: {
      unique: "Counterparties",
      uniqueTooltip:
        "Distinct external addresses observed in transfers or transaction calls.",
      topCounterparty: "Top Counterparty",
      topCounterpartyTooltip:
        "{count} transactions ({share}% of sampled activity).",
      incoming: "Incoming",
      incomingTooltip:
        "Counterparty interactions involving inbound transfers or external senders.",
      outgoing: "Outgoing",
      outgoingTooltip:
        "Counterparty interactions involving outbound transfers initiated by this account.",
    },
    columns: {
      address: "Address",
      transactions: "Txns",
      incoming: "In",
      outgoing: "Out",
      share: "Share",
      lastActive: "Last Active",
    },
    emptyTitle: "No counterparties found",
    emptyDescription:
      "No external counterparty interactions were found in the sampled transactions.",
    errorTitle: "Unable to load counterparty analytics",
  },
  gas: {
    rolling30: "Last 30 Days",
    rolling90: "Last 90 Days",
    dailyGasTitle: "Daily Gas Spent (APT)",
    dailyGasSubtitle: "Actual on-chain gas fees per day in the selected window",
    dailyTxTitle: "Daily Transaction Volume",
    dailyTxSubtitle: "Indexed user transactions per day in the selected window",
    txGasSourceNotice:
      "This account did not directly pay gas in the sampled transactions; showing gas paid by senders interacting with it.",
    kpi: {
      totalGas: "Total Gas Spent",
      totalGasTooltip: "Total gas fees in APT across the selected window.",
      totalGasWithUsdTooltip:
        "Total gas fees in APT across the selected window (≈ {usd} at current APT price).",
      avgGas: "Avg Gas / Tx",
      avgGasTooltip: "Average gas fee per transaction in the selected window.",
      avgGasWithUsdTooltip:
        "Average gas fee per transaction in the selected window (≈ {usd} at current APT price).",
    },
    loadingFees: "Loading gas fees...",
    errorTitle: "Unable to load gas and activity analytics",
  },
} as const;
