/**
 * All UI strings live here. English only for now; the shape is ready for
 * a second dictionary when i18n (TNX-23) lands.
 */
export const en = {
  app: { name: "Tinex", tagline: "Prototype" },
  nav: {
    dashboard: "Home",
    transactions: "Transactions",
    accounts: "Accounts",
    analytics: "Analytics",
    budgets: "Budgets",
    categories: "Categories",
    scheduled: "Scheduled",
    wishlists: "Wishlists",
    import: "Import",
    settings: "Settings",
    more: "More",
    add: "Add",
  },
  common: {
    loading: "Loading…",
    save: "Save",
    cancel: "Cancel",
    comingSoon: "This screen is designed in a later step.",
    total: "Total",
    seeAll: "See all",
  },
  dashboard: {
    available: "Available balance",
    accounts: "Accounts",
    recent: "Recent transactions",
  },
  tx: {
    add: "Add transaction",
    expense: "Expense",
    income: "Income",
    account: "Account",
    amount: "Amount",
    name: "Name",
    namePlaceholder: "e.g. Silpo",
    category: "Category",
    date: "Date",
    time: "Time",
    added: "Transaction added",
    empty: "No transactions yet",
  },
  settings: {
    appearance: "Appearance",
    theme: "Theme",
    dark: "Dark",
    light: "Light",
    format: "Currency & format",
    baseCurrency: "Base currency",
    baseCurrencyHint: "Totals across accounts are converted to this currency.",
    numberFormat: "Number format",
    data: "Prototype data",
    reset: "Reset to demo data",
    resetHint: "Restores the seed accounts and transactions. Your changes are lost.",
    resetDone: "Demo data restored",
  },
} as const;

export const t = en;
