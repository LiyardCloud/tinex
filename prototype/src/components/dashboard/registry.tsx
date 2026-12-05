"use client";

import {
  AccountsWidget,
  AttentionWidget,
  BudgetsWidget,
  type DashStage,
  GetStartedWidget,
  type Breakpoint,
  type DashCtx,
  HeroWidget,
  QuickLinksWidget,
  SavingsWidget,
  SpendingWidget,
  TrendWidget,
  UpcomingWidget,
} from "./widgets";

/**
 * Dashboard = a list of independent widgets (brainstorm 30.11).
 * Turning one on or off is a dev switch, not a user setting (I2): flip `enabled`
 * or drop the id from a layout. Each breakpoint has its own layout, and a widget
 * may render differently per breakpoint (`bp`).
 */
export type WidgetId = "hero" | "attention" | "budgets" | "quickLinks" | "accounts" | "upcoming" | "spending" | "trend" | "savings" | "getStarted";

export interface WidgetDef {
  id: WidgetId;
  label: string;
  enabled: boolean;
  render: (ctx: DashCtx, bp: Breakpoint) => React.ReactNode;
}

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  hero: { id: "hero", label: "Balance", enabled: true, render: (c) => <HeroWidget ctx={c} /> },
  attention: { id: "attention", label: "Needs attention", enabled: true, render: (c) => <AttentionWidget ctx={c} /> },
  budgets: { id: "budgets", label: "Budgets", enabled: true, render: (c) => <BudgetsWidget ctx={c} /> },
  quickLinks: { id: "quickLinks", label: "Go to", enabled: true, render: () => <QuickLinksWidget /> },
  accounts: { id: "accounts", label: "Accounts", enabled: true, render: (c) => <AccountsWidget ctx={c} /> },
  upcoming: { id: "upcoming", label: "Coming up", enabled: true, render: (c) => <UpcomingWidget ctx={c} /> },
  spending: { id: "spending", label: "Spending", enabled: true, render: (c) => <SpendingWidget ctx={c} /> },
  trend: { id: "trend", label: "Trend", enabled: true, render: (c) => <TrendWidget ctx={c} /> },
  getStarted: { id: "getStarted", label: "Get started", enabled: true, render: (c) => <GetStartedWidget ctx={c} /> },
  savings: { id: "savings", label: "Savings", enabled: true, render: (c) => <SavingsWidget ctx={c} /> },
};

/** Phones: one column, overview only. */
export const MOBILE_LAYOUT: WidgetId[] = ["hero", "attention", "budgets", "quickLinks"];

/**
 * Desktop: rows; each row is a main column and a right rail (D3 from I1). I3: D3b won —
 * balance in the main column, no full-width strip. Widget titles sit inside the cards
 * (WidgetCard), so the first blocks of both columns share the top edge.
 */
export interface DeskRow {
  main: WidgetId[];
  rail: WidgetId[];
}

export const DESK_ROWS: DeskRow[] = [
  { main: ["hero", "trend"], rail: ["attention", "budgets"] },
  { main: ["spending"], rail: ["upcoming", "accounts"] },
];

/**
 * Empty states (01.12): the balance card always shows, even with no accounts (comment 01.12); other widgets
 * would be zeros, so the steps replace them. Accounts but no transactions → accounts in the desktop rail.
 */
export const LAYOUTS: Record<DashStage, { mobile: WidgetId[]; desk: DeskRow[] }> = {
  noAccounts: { mobile: ["hero", "getStarted"], desk: [{ main: ["hero", "getStarted"], rail: [] }] },
  noTransactions: { mobile: ["hero", "getStarted", "quickLinks"], desk: [{ main: ["hero", "getStarted"], rail: ["accounts"] }] },
  full: { mobile: MOBILE_LAYOUT, desk: DESK_ROWS },
};
