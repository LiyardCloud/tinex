/**
 * Pure calculations over mock data. Screens never sum money themselves:
 * everything that the product will need (balances, periods, runway, transfer losses)
 * lives here so it can move to the product as one module.
 */
import type { Account, Budget, Category, Currency, MockData, ScheduledPayment, Transaction, Transfer, WishlistItem, WishStatus } from "./mock/types";
import { accountBalance, sortByDateDesc } from "./mock/store";
import { convert } from "./rates";
import { barUnit, containsDate, dayKey, type Period, periodOf, shiftPeriod } from "./period";
import { dateFmt } from "@/lib/date-format";

export const round2 = (n: number) => Math.round(n * 100) / 100;

/* ---------- accounts ---------- */

/** Savings are capital, not money to spend this month (prod rule). The flag, not the type, decides (A1). */
export const isLiquid = (a: Account) => !a.saving && !a.archived;

/** Accounts that show in lists, pickers and balances. Archived ones keep only their history. */
export const activeAccounts = (data: MockData) => data.accounts.filter((a) => !a.archived);

/** The account Add starts with: the default one, else the first active one. */
export const defaultAccount = (data: MockData): Account | undefined => activeAccounts(data).find((a) => a.isDefault) ?? activeAccounts(data)[0];

/** How much history an account has (for the delete / archive dialog). */
export function accountUsage(data: MockData, id: string) {
  return {
    transactions: data.transactions.filter((t) => t.accountId === id).length,
    transfers: data.transfers.filter((t) => t.fromAccountId === id || t.toAccountId === id).length,
  };
}

/** What points at a category (for merge / delete, C1). */
export function categoryUsage(data: MockData, id: string) {
  return {
    transactions: data.transactions.filter((t) => t.categoryId === id).length,
    scheduled: data.scheduled.filter((s) => s.categoryId === id).length,
    budget: data.budgets.find((b) => b.categoryId === id),
  };
}

export function balancesBase(data: MockData, base: Currency, now = new Date()) {
  let total = 0;
  let liquid = 0;
  for (const a of activeAccounts(data)) {
    const v = convert(accountBalance(data, a, now), a.currency, base);
    total += v;
    if (isLiquid(a)) liquid += v;
  }
  return { total: round2(total), liquid: round2(liquid) };
}

/* ---------- feed (transactions + transfers) ---------- */

export type FeedItem =
  | { type: "tx"; id: string; date: string; seq: number; tx: Transaction }
  | { type: "transfer"; id: string; date: string; seq: number; tr: Transfer };

export interface FeedFilter {
  accountId?: string;
  period?: Period;
  kind?: "expense" | "income" | "transfer";
  categoryId?: string;
  query?: string;
}

export function buildFeed(data: MockData, f: FeedFilter = {}): FeedItem[] {
  const q = f.query?.trim().toLowerCase();
  const items: FeedItem[] = [];
  if (f.kind !== "transfer") {
    for (const tx of data.transactions) {
      if (f.accountId && tx.accountId !== f.accountId) continue;
      if (f.kind && tx.kind !== f.kind) continue;
      if (f.categoryId && tx.categoryId !== f.categoryId) continue;
      if (f.period && !containsDate(f.period, tx.date)) continue;
      if (q && !tx.name.toLowerCase().includes(q)) continue;
      items.push({ type: "tx", id: tx.id, date: tx.date, seq: tx.seq, tx });
    }
  }
  if (!f.kind || f.kind === "transfer") {
    if (!f.categoryId) {
      for (const tr of data.transfers) {
        if (f.accountId && tr.fromAccountId !== f.accountId && tr.toAccountId !== f.accountId) continue;
        if (f.period && !containsDate(f.period, tr.date)) continue;
        if (q && !"transfer".includes(q)) continue;
        items.push({ type: "transfer", id: tr.id, date: tr.date, seq: tr.seq, tr });
      }
    }
  }
  return sortByDateDesc(items);
}

/**
 * Signed effect of an item. With an account: in that account's currency, transfers included.
 * Without: in base currency, transfers count as 0 (money only moved), except fees.
 */
export function signedAmount(data: MockData, item: FeedItem, base: Currency, accountId?: string): { amount: number; currency: Currency } {
  const acc = (id: string) => data.accounts.find((a) => a.id === id)!;
  if (item.type === "tx") {
    const a = acc(item.tx.accountId);
    const v = item.tx.kind === "income" ? item.tx.amount : -item.tx.amount;
    return accountId ? { amount: v, currency: a.currency } : { amount: convert(v, a.currency, base), currency: base };
  }
  const tr = item.tr;
  if (accountId) {
    if (tr.fromAccountId === accountId) return { amount: -(tr.amountFrom + tr.fee), currency: acc(accountId).currency };
    return { amount: tr.amountTo, currency: acc(accountId).currency };
  }
  return { amount: -convert(tr.fee, acc(tr.fromAccountId).currency, base), currency: base };
}

export interface DayGroupData {
  key: string;
  date: string;
  items: FeedItem[];
  total: number;
  currency: Currency;
}

/** Groups an already sorted feed by local day. Order inside a day is kept as is. */
export function groupByDay(data: MockData, feed: FeedItem[], base: Currency, accountId?: string): DayGroupData[] {
  const groups: DayGroupData[] = [];
  for (const item of feed) {
    const key = dayKey(item.date);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      const currency = accountId ? data.accounts.find((a) => a.id === accountId)!.currency : base;
      g = { key, date: item.date, items: [], total: 0, currency };
      groups.push(g);
    }
    g.items.push(item);
    g.total = round2(g.total + signedAmount(data, item, base, accountId).amount);
  }
  return groups;
}

/* ---------- period stats ---------- */

/**
 * What to compare a period with. A finished period: the whole previous one. The current period: the previous one cut
 * at the same point (1–5 Dec vs 1–5 Nov), else day 1 of a month always looks like a huge drop.
 */
export function previousSpan(p: Period, now = new Date()): Period {
  const prev = shiftPeriod(p, -1);
  if (!(now >= p.start && now < p.end)) return prev;
  const end = new Date(prev.start.getTime() + (now.getTime() - p.start.getTime()));
  return { ...prev, end: end < prev.end ? end : prev.end };
}

export function periodTotals(data: MockData, p: Period, base: Currency, accountId?: string, now = new Date()) {
  let income = 0;
  let expense = 0;
  for (const tx of data.transactions) {
    if (accountId && tx.accountId !== accountId) continue;
    if (!containsDate(p, tx.date) || new Date(tx.date) > now) continue;
    const a = data.accounts.find((x) => x.id === tx.accountId)!;
    const v = accountId ? tx.amount : convert(tx.amount, a.currency, base);
    if (tx.kind === "income") income += v;
    else expense += v;
  }
  return { income: round2(income), expense: round2(expense), net: round2(income - expense) };
}

export interface CategoryRow {
  category: Category;
  amount: number;
  previous: number;
  share: number;
  count: number;
}

/** Every category with spending in the period (not top-5), with the previous period for the delta. */
export function categoryBreakdown(data: MockData, p: Period, base: Currency, kind: "expense" | "income" = "expense", now = new Date()): CategoryRow[] {
  const prev = previousSpan(p, now);
  const cur = new Map<string, { amount: number; count: number }>();
  const old = new Map<string, number>();
  for (const tx of data.transactions) {
    if (tx.kind !== kind || new Date(tx.date) > now) continue;
    const a = data.accounts.find((x) => x.id === tx.accountId)!;
    const v = convert(tx.amount, a.currency, base);
    if (containsDate(p, tx.date)) {
      const c = cur.get(tx.categoryId) ?? { amount: 0, count: 0 };
      cur.set(tx.categoryId, { amount: c.amount + v, count: c.count + 1 });
    } else if (containsDate(prev, tx.date)) {
      old.set(tx.categoryId, (old.get(tx.categoryId) ?? 0) + v);
    }
  }
  const total = [...cur.values()].reduce((s, c) => s + c.amount, 0) || 1;
  return data.categories
    .filter((c) => c.kind === kind && (cur.has(c.id) || old.has(c.id)))
    .map((category) => {
      const c = cur.get(category.id) ?? { amount: 0, count: 0 };
      return { category, amount: round2(c.amount), previous: round2(old.get(category.id) ?? 0), share: c.amount / total, count: c.count };
    })
    .sort((a, b) => b.amount - a.amount || b.previous - a.previous);
}

/** Income and expense per month for the last n months, oldest first. */
export function monthlySeries(data: MockData, base: Currency, n = 6, now = new Date()) {
  const out: { key: string; label: string; income: number; expense: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const p: Period = { unit: "month", start, end: new Date(start.getFullYear(), start.getMonth() + 1, 1) };
    const t = periodTotals(data, p, base, undefined, now);
    out.push({ key: dayKey(start), label: dateFmt({ month: "short" }).format(start), income: t.income, expense: t.expense });
  }
  return out;
}

/** End-of-day balance for every day in [start, end), in the account currency or in base for all accounts. */
export function balanceSeries(data: MockData, base: Currency, start: Date, end: Date, accountId?: string, now = new Date()) {
  const accounts = accountId ? data.accounts.filter((a) => a.id === accountId) : data.accounts;
  const last = end < now ? end : now;
  const out: { key: string; label: string; value: number }[] = [];
  const d = new Date(start);
  while (d < last) {
    const eod = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
    const at = eod > now ? now : eod;
    let v = 0;
    for (const a of accounts) v += accountId ? accountBalance(data, a, at) : convert(accountBalance(data, a, at), a.currency, base);
    out.push({ key: dayKey(d), label: dateFmt({ day: "numeric", month: "short" }).format(d), value: round2(v) });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/* ---------- scheduled / upcoming ---------- */

export interface UpcomingItem {
  id: string;
  kind: "expense" | "income";
  name: string;
  date: string;
  amount: number;
  currency: Currency;
  categoryId: string;
  accountId: string;
  source: "scheduled" | "future";
}

export const REPEAT_LABEL: Record<ScheduledPayment["repeat"], string> = { once: "Once", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };

/** Dates of a scheduled payment after `from` and up to `until` (both exclusive / inclusive), honouring the end date. */
export function occurrences(s: ScheduledPayment, from: Date, until: Date, limit = 500): Date[] {
  const out: Date[] = [];
  const end = s.endDate ? new Date(s.endDate) : null;
  const d = new Date(s.nextDate);
  const anchorDay = d.getDate();
  for (let i = 0; d <= until && out.length < limit; i++) {
    if (end && d > end) break;
    if (d > from) out.push(new Date(d));
    if (s.repeat === "once") break;
    if (s.repeat === "weekly") d.setDate(d.getDate() + 7);
    else {
      // Keep the day of month (31 Jan → 28 Feb → 31 Mar), not drift to the 28th.
      const step = s.repeat === "monthly" ? 1 : 12;
      const y = d.getFullYear();
      const m = d.getMonth() + step;
      const last = new Date(y, m + 1, 0).getDate();
      d.setFullYear(y, m, Math.min(anchorDay, last));
    }
  }
  return out;
}

/** The next date after now, or null when the payment is over (a past "once", or past its end date). */
export const nextOccurrence = (s: ScheduledPayment, now = new Date()) => occurrences(s, now, new Date(now.getFullYear() + 50, 0, 1), 1)[0] ?? null;

/** What the payment costs an average month, in `base`. A one-off counts nothing. */
export function scheduledMonthly(data: MockData, s: ScheduledPayment, base: Currency) {
  const cur = data.accounts.find((a) => a.id === s.accountId)?.currency ?? base;
  const v = convert(s.amount, cur, base);
  const k = s.repeat === "weekly" ? WEEKS_PER_MONTH : s.repeat === "monthly" ? 1 : s.repeat === "yearly" ? 1 / 12 : 0;
  return round2(v * k);
}

/** Header numbers for /scheduled: regular cost a month and what is still due this month, in `base`. */
export function scheduledSummary(data: MockData, base: Currency, now = new Date()) {
  let perMonth = 0;
  let incomePerMonth = 0;
  for (const s of data.scheduled) {
    if (!nextOccurrence(s, now)) continue;
    if (s.kind === "income") incomePerMonth += scheduledMonthly(data, s, base);
    else perMonth += scheduledMonthly(data, s, base);
  }
  const month = upcoming(data, endOfMonth(now), now).filter((i) => i.source === "scheduled" && i.kind === "expense");
  return {
    perMonth: round2(perMonth),
    incomePerMonth: round2(incomePerMonth),
    leftThisMonth: upcomingTotals(month, base).expense,
    leftCount: month.length,
  };
}

/** Past transactions that look like this payment (same kind, category and name): its real history. */
export function scheduledHistory(data: MockData, s: ScheduledPayment, now = new Date()): FeedItem[] {
  const name = s.name.trim().toLowerCase();
  return buildFeed(data, { kind: s.kind, categoryId: s.categoryId }).filter((f) => f.type === "tx" && f.tx.name.trim().toLowerCase() === name && new Date(f.date) <= now);
}

/** Scheduled payments and future-dated transactions until `until`. Forecast only, never executed. */
export function upcoming(data: MockData, until: Date, now = new Date()): UpcomingItem[] {
  const acc = (id: string) => data.accounts.find((a) => a.id === id)!;
  const items: UpcomingItem[] = [];
  for (const s of data.scheduled) {
    for (const d of occurrences(s, now, until)) {
      const date = d.toISOString();
      items.push({ id: `${s.id}@${date}`, kind: s.kind, name: s.name, date, amount: s.amount, currency: acc(s.accountId).currency, categoryId: s.categoryId, accountId: s.accountId, source: "scheduled" });
    }
  }
  for (const tx of data.transactions) {
    const d = new Date(tx.date);
    if (d > now && d <= until) {
      items.push({ id: tx.id, kind: tx.kind, name: tx.name, date: tx.date, amount: tx.amount, currency: acc(tx.accountId).currency, categoryId: tx.categoryId, accountId: tx.accountId, source: "future" });
    }
  }
  return items.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function upcomingTotals(items: UpcomingItem[], base: Currency) {
  let income = 0;
  let expense = 0;
  for (const i of items) {
    const v = convert(i.amount, i.currency, base);
    if (i.kind === "income") income += v;
    else expense += v;
  }
  return { income: round2(income), expense: round2(expense) };
}

export const endOfMonth = (now = new Date()) => new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

/* ---------- budgets ---------- */

export const BUDGET_PERIOD_LABEL: Record<Budget["period"], string> = { month: "Monthly", week: "Weekly" };

const DAY = 86_400_000;
const WEEKS_PER_MONTH = 365.25 / 12 / 7;

/** The budget's window that contains `at`: the calendar month, or the Monday-to-Sunday week. */
export const budgetWindow = (b: Budget, at = new Date()): Period => periodOf(b.period, at);

/** A weekly limit as a monthly one (×4.35): for Runway and "within budgets". */
export const monthlyLimit = (b: Budget) => (b.period === "week" ? b.limit * WEEKS_PER_MONTH : b.limit);

/** Limit for any span: a weekly budget over a month counts days / 7 weeks. */
const limitFor = (b: Budget, p: Period) => {
  if (b.period === p.unit) return b.limit;
  const days = (p.end.getTime() - p.start.getTime()) / DAY;
  return b.period === "week" ? (b.limit * days) / 7 : (b.limit * days) / (365.25 / 12);
};

/** Spent in the budget's category inside `p` up to `cutoff`, in the budget's currency. */
export function budgetSpent(data: MockData, b: Budget, p: Period, cutoff = new Date()): number {
  let spent = 0;
  for (const tx of data.transactions) {
    if (tx.categoryId !== b.categoryId || tx.kind !== "expense" || !containsDate(p, tx.date) || new Date(tx.date) > cutoff) continue;
    const a = data.accounts.find((x) => x.id === tx.accountId)!;
    spent += convert(tx.amount, a.currency, b.currency);
  }
  return round2(spent);
}

/**
 * over: past the limit. ahead: spent more than 10 points above the share of the period gone
 * (the "today" mark on the bar). near: 80%+ but on pace. ok: the rest.
 */
export type BudgetStatus = "over" | "ahead" | "near" | "ok";

export interface BudgetState {
  budget: Budget;
  category: Category;
  window: Period;
  spent: number;
  ratio: number;
  /** Share of the window already gone, 0–1: where the "today" mark sits. */
  pace: number;
  left: number;
  /** Days left including today. */
  daysLeft: number;
  /** What can still be spent per day to stay within. */
  perDay: number;
  status: BudgetStatus;
}

const STATUS_ORDER: Record<BudgetStatus, number> = { over: 0, ahead: 1, near: 2, ok: 3 };

export function budgetState(data: MockData, b: Budget, now = new Date()): BudgetState {
  const window = budgetWindow(b, now);
  const spent = budgetSpent(data, b, window, now);
  const ratio = b.limit > 0 ? spent / b.limit : 0;
  const span = window.end.getTime() - window.start.getTime();
  const pace = Math.min(1, Math.max(0, (now.getTime() - window.start.getTime()) / span));
  const daysLeft = Math.max(1, Math.ceil((window.end.getTime() - now.getTime()) / DAY));
  const left = round2(b.limit - spent);
  const status: BudgetStatus = ratio >= 1 ? "over" : ratio > pace + 0.1 ? "ahead" : ratio >= 0.8 ? "near" : "ok";
  return {
    budget: b,
    category: data.categories.find((c) => c.id === b.categoryId)!,
    window,
    spent,
    ratio,
    pace,
    left,
    daysLeft,
    perDay: round2(Math.max(left, 0) / daysLeft),
    status,
  };
}

/** Every budget, worst first: over → ahead of pace → near the limit → fine; then by % used. */
export function budgetProgress(data: MockData, now = new Date()): BudgetState[] {
  return data.budgets
    .map((b) => budgetState(data, b, now))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.ratio - a.ratio);
}

/** All budgets for the current month in the base currency; weekly limits count days / 7 weeks of the month. */
export function budgetsSummary(data: MockData, base: Currency, now = new Date()) {
  const month = periodOf("month", now);
  let limit = 0;
  let spent = 0;
  for (const b of data.budgets) {
    limit += convert(limitFor(b, month), b.currency, base);
    spent += convert(budgetSpent(data, b, month, now), b.currency, base);
  }
  const daysLeft = Math.max(1, Math.ceil((month.end.getTime() - now.getTime()) / DAY));
  const pace = (now.getTime() - month.start.getTime()) / (month.end.getTime() - month.start.getTime());
  const left = round2(limit - spent);
  return { month, limit: round2(limit), spent: round2(spent), left, ratio: limit ? spent / limit : 0, pace, daysLeft, perDay: round2(Math.max(left, 0) / daysLeft) };
}

/**
 * The budget in its past windows (months or weeks), oldest first, the current one last.
 * Starts at the first window that has any transaction in the data, at most `n` windows.
 */
export function budgetHistory(data: MockData, b: Budget, n = 12, now = new Date()) {
  const first = data.transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const firstAt = first ? new Date(first) : now;
  const current = budgetWindow(b, now);
  const label = dateFmt(b.period === "month" ? { month: "short" } : { day: "numeric", month: "short" });
  const out: { label: string; spent: number; limit: number; current: boolean }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const p = shiftPeriod(current, -i);
    if (p.end <= firstAt) continue;
    out.push({ label: label.format(p.start), spent: budgetSpent(data, b, p, now), limit: b.limit, current: i === 0 });
  }
  return out;
}

/** Average spend of a category per budget window over the 3 full months before now (dialog hint). */
export function categoryAverage(data: MockData, categoryId: string, period: Budget["period"], currency: Currency, now = new Date()): number {
  const from = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  const to = new Date(now.getFullYear(), now.getMonth(), 1);
  let sum = 0;
  for (const tx of data.transactions) {
    if (tx.categoryId !== categoryId || tx.kind !== "expense") continue;
    const d = new Date(tx.date);
    if (d < from || d >= to) continue;
    const a = data.accounts.find((x) => x.id === tx.accountId)!;
    sum += convert(tx.amount, a.currency, currency);
  }
  const perMonth = sum / 3;
  return round2(period === "week" ? perMonth / WEEKS_PER_MONTH : perMonth);
}

/* ---------- runway ---------- */

export type RunwayScenario = "current" | "liquid" | "lean";

export const RUNWAY_SCENARIOS: { id: RunwayScenario; label: string; hint: string }[] = [
  { id: "current", label: "Current spend", hint: "All accounts, average spend of the last 3 full months" },
  { id: "liquid", label: "Cash & cards", hint: "Only money you can spend today: no savings or broker" },
  { id: "lean", label: "Spend −20%", hint: "All accounts, if you cut spending by a fifth" },
];

/**
 * How long the money lasts with no income at all. Income is never assumed:
 * a past salary may not come again.
 */
export function runway(data: MockData, base: Currency, scenario: RunwayScenario, now = new Date()) {
  const { total, liquid } = balancesBase(data, base, now);
  let burn = 0;
  for (let i = 1; i <= 3; i++) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const p: Period = { unit: "month", start, end: new Date(start.getFullYear(), start.getMonth() + 1, 1) };
    burn += periodTotals(data, p, base, undefined, now).expense;
  }
  burn = burn / 3;
  if (scenario === "lean") burn *= 0.8;
  const capital = scenario === "liquid" ? liquid : total;
  const months = burn > 0 ? capital / burn : Infinity;
  const until = new Date(now);
  until.setDate(until.getDate() + Math.floor(months * 30.4));
  const points: { label: string; value: number }[] = [];
  const horizon = Math.min(Math.ceil(months) + 1, 48);
  for (let i = 0; i <= horizon; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    points.push({ label: dateFmt({ month: "short", year: "2-digit" }).format(d), value: Math.max(0, round2(capital - burn * i)) });
  }
  return { capital: round2(capital), burn: round2(burn), months, until, points };
}

/* ---------- transfers ---------- */

export interface TransferLoss {
  transfer: Transfer;
  /** Negative = you lost money vs the market rate, in base currency. Fee included. */
  lossBase: number;
  /** Rate spread vs market, percent (negative = worse than market). */
  spreadPct: number;
  converted: boolean;
}

/** Hidden conversion losses in the period. Same-currency transfers lose only the fee. */
export function transferLosses(data: MockData, p: Period, base: Currency): { items: TransferLoss[]; total: number } {
  const acc = (id: string) => data.accounts.find((a) => a.id === id)!;
  const items: TransferLoss[] = [];
  for (const tr of data.transfers) {
    if (!containsDate(p, tr.date)) continue;
    const from = acc(tr.fromAccountId).currency;
    const to = acc(tr.toAccountId).currency;
    const market = convert(tr.amountFrom, from, to);
    const spread = tr.amountTo - market;
    const lossBase = convert(spread, to, base) - convert(tr.fee, from, base);
    items.push({ transfer: tr, lossBase: round2(lossBase), spreadPct: market ? (spread / market) * 100 : 0, converted: from !== to });
  }
  return { items, total: round2(items.reduce((s, i) => s + i.lossBase, 0)) };
}

/* ---------- analytics ---------- */

interface Bucket {
  start: Date;
  end: Date;
  label: string;
}

/** Bars of the spending chart, see `barUnit`. */
function bucketsOf(p: Period): Bucket[] {
  const out: Bucket[] = [];
  const day = dateFmt({ day: "numeric", month: "short" });
  const step = barUnit(p);
  const d = new Date(p.start);
  while (d < p.end) {
    const start = new Date(d);
    if (step === "month") d.setMonth(d.getMonth() + 1);
    else d.setDate(d.getDate() + (step === "week" ? 7 : 1));
    const end = d < p.end ? new Date(d) : new Date(p.end);
    const label =
      step === "month"
        ? dateFmt({ month: "short" }).format(start)
        : p.unit === "week"
          ? dateFmt({ weekday: "short" }).format(start)
          : day.format(start);
    out.push({ start, end, label });
  }
  return out;
}

export interface SpendingPoint {
  label: string;
  /** null = still in the future (no bar). */
  spent: number | null;
  /** Same bucket of the previous period (e.g. the 5th of last month). */
  previous: number | null;
}

/** Spending per bar in the period, next to the same bar of the previous period. */
export function spendingSeries(data: MockData, p: Period, base: Currency, now = new Date()): SpendingPoint[] {
  const cur = bucketsOf(p);
  const prev = bucketsOf(shiftPeriod(p, -1));
  const sum = (b: Bucket) => {
    let s = 0;
    for (const tx of data.transactions) {
      if (tx.kind !== "expense") continue;
      const d = new Date(tx.date);
      if (d < b.start || d >= b.end || d > now) continue;
      const a = data.accounts.find((x) => x.id === tx.accountId)!;
      s += convert(tx.amount, a.currency, base);
    }
    return round2(s);
  };
  const prevSums = prev.map(sum);
  // No data at all in the previous period (before the history starts): no line, not a flat zero.
  const hasPrev = prevSums.some((v) => v > 0);
  return cur.map((b, i) => ({
    label: b.label,
    spent: b.start > now ? null : sum(b),
    previous: hasPrev && i < prevSums.length ? prevSums[i] : null,
  }));
}

/* ---------- runway: forecast and history ---------- */

/** First day of the first calendar month fully covered by the data (null = no transactions). */
function firstFullMonth(data: MockData): Date | null {
  if (data.transactions.length === 0) return null;
  const first = data.transactions.reduce((m, t) => (t.date < m ? t.date : m), data.transactions[0].date);
  const d = new Date(first);
  return d.getDate() === 1 && d.getHours() < 1 ? new Date(d.getFullYear(), d.getMonth(), 1) : new Date(d.getFullYear(), d.getMonth() + 1, 1);
}

/**
 * Monthly spend per category: the average of the 3 full months before `at`'s month (same rule as the
 * Home Runway). With `budgets`, a budgeted category counts at most its limit: "if you keep to your budgets".
 */
function monthlyBurn(data: MockData, base: Currency, at: Date, budgets: boolean): number {
  const from = new Date(at.getFullYear(), at.getMonth() - 3, 1);
  const to = new Date(at.getFullYear(), at.getMonth(), 1);
  const byCat = new Map<string, number>();
  for (const tx of data.transactions) {
    if (tx.kind !== "expense") continue;
    const d = new Date(tx.date);
    if (d < from || d >= to) continue;
    const a = data.accounts.find((x) => x.id === tx.accountId)!;
    byCat.set(tx.categoryId, (byCat.get(tx.categoryId) ?? 0) + convert(tx.amount, a.currency, base) / 3);
  }
  let burn = 0;
  for (const [cat, avg] of byCat) {
    const b = budgets ? data.budgets.find((x) => x.categoryId === cat) : undefined;
    burn += b ? Math.min(avg, convert(monthlyLimit(b), b.currency, base)) : avg;
  }
  return burn;
}

export interface RunwayForecast {
  liquid: number;
  current: { burn: number; months: number; runsOut: Date | null };
  budget: { burn: number; months: number; runsOut: Date | null };
  /** The 3 full months the spend is averaged over. */
  basis: { from: Date; to: Date };
  /** Available balance going down month by month, for both forecasts. */
  points: { label: string; current: number; budget: number }[];
}

/**
 * Two forecasts from the same Available balance (cards + cash), no income assumed:
 * the spend of the last 3 full months, and the same spend with budgeted categories capped at their limits.
 */
export function runwayForecast(data: MockData, base: Currency, now = new Date()): RunwayForecast {
  const { liquid } = balancesBase(data, base, now);
  const cur = monthlyBurn(data, base, now, false);
  const bud = monthlyBurn(data, base, now, true);
  const months = (burn: number) => (burn > 0 ? Math.max(liquid, 0) / burn : Infinity);
  const longest = Math.max(months(cur), months(bud));
  const horizon = Number.isFinite(longest) ? Math.min(Math.ceil(longest) + 1, 36) : 12;
  const month = dateFmt({ month: "short" });
  // "Dec '26", not "Dec 26" (reads like a date).
  const label = (d: Date) => `${month.format(d)} '${String(d.getFullYear()).slice(2)}`;
  const points = Array.from({ length: horizon + 1 }, (_, i) => ({
    label: label(new Date(now.getFullYear(), now.getMonth() + i, 1)),
    current: Math.max(0, round2(liquid - cur * i)),
    budget: Math.max(0, round2(liquid - bud * i)),
  }));
  // Date the money ends: whole months added, then the fraction of the month it lands in.
  const runsOut = (m: number) => {
    if (!Number.isFinite(m)) return null;
    const whole = Math.floor(m);
    const d = new Date(now.getFullYear(), now.getMonth() + whole, now.getDate());
    const len = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(d.getDate() + Math.round((m - whole) * len));
    return d;
  };
  const basis = { from: new Date(now.getFullYear(), now.getMonth() - 3, 1), to: new Date(now.getFullYear(), now.getMonth() - 1, 1) };
  return {
    liquid,
    current: { burn: round2(cur), months: months(cur), runsOut: runsOut(months(cur)) },
    budget: { burn: round2(bud), months: months(bud), runsOut: runsOut(months(bud)) },
    basis,
    points,
  };
}

/**
 * Runway as it was week by week: Available balance on that day / the spend of the 3 full months before it.
 * Starts once 3 full months of data exist; the last point is today and equals the Home number.
 */
export function runwayHistory(data: MockData, base: Currency, now = new Date()): { label: string; value: number }[] {
  const first = firstFullMonth(data);
  if (!first) return [];
  const start = new Date(first.getFullYear(), first.getMonth() + 3, 1);
  if (start > now) return [];
  const label = dateFmt({ day: "numeric", month: "short" });
  const out: { label: string; value: number }[] = [];
  const point = (at: Date) => {
    const burn = monthlyBurn(data, base, at, false);
    if (burn <= 0) return;
    out.push({ label: label.format(at), value: Math.round((balancesBase(data, base, at).liquid / burn) * 10) / 10 });
  };
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59);
  while (d < now) {
    point(new Date(d));
    d.setDate(d.getDate() + 7);
  }
  point(now);
  return out;
}

/** Converted transfers of the period grouped by currency pair ("USD → UAH"). */
export function transferPairs(data: MockData, items: TransferLoss[]) {
  const cur = (id: string) => data.accounts.find((a) => a.id === id)!.currency;
  const map = new Map<string, { pair: string; count: number; lossBase: number }>();
  for (const i of items) {
    if (!i.converted) continue;
    const pair = `${cur(i.transfer.fromAccountId)} → ${cur(i.transfer.toAccountId)}`;
    const e = map.get(pair) ?? { pair, count: 0, lossBase: 0 };
    map.set(pair, { pair, count: e.count + 1, lossBase: round2(e.lossBase + i.lossBase) });
  }
  return [...map.values()].sort((a, b) => a.lossBase - b.lossBase);
}

/* ---------- insights ---------- */

export type Insight =
  | { kind: "pace"; spent: number; projected: number; previous: number }
  | { kind: "daily"; average: number; previous: number }
  | { kind: "sofar"; spent: number; previous: number; days: number }
  | { kind: "up" | "down"; category: Category; amount: number; previous: number }
  | { kind: "largest"; name: string; category?: Category; amount: number; date: string }
  | { kind: "budgets"; kept: number; total: number; over: Category[] };

/**
 * Plain facts about the period for the Insights card (AN1 comment): pace or daily average, the category that grew
 * and the one that shrank the most vs the previous period, the largest single expense, budgets kept (months only).
 * Numbers only, no generated text: the screen words them.
 */
export function periodInsights(data: MockData, p: Period, base: Currency, now = new Date()): Insight[] {
  const out: Insight[] = [];
  const prevP = shiftPeriod(p, -1);
  const cur = periodTotals(data, p, base, undefined, now);
  const days = (a: Date, b: Date) => Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000));

  if (now >= p.start && now < p.end) {
    const elapsed = days(p.start, now);
    const total = days(p.start, p.end);
    // Projecting from a few days is noise (rent on the 1st × 31); before that, compare with the same days last time.
    if (cur.expense > 0 && elapsed >= Math.min(7, Math.ceil(total / 2))) {
      out.push({ kind: "pace", spent: cur.expense, projected: round2((cur.expense / elapsed) * total), previous: periodTotals(data, prevP, base, undefined, now).expense });
    } else if (cur.expense > 0) {
      out.push({ kind: "sofar", spent: cur.expense, previous: periodTotals(data, previousSpan(p, now), base, undefined, now).expense, days: elapsed });
    }
  } else if (cur.expense > 0) {
    const prev = periodTotals(data, prevP, base, undefined, now);
    out.push({ kind: "daily", average: round2(cur.expense / days(p.start, p.end)), previous: round2(prev.expense / days(prevP.start, prevP.end)) });
  }

  const rows = categoryBreakdown(data, p, base, "expense", now).filter((r) => r.previous > 0);
  const up = [...rows].sort((a, b) => b.amount - b.previous - (a.amount - a.previous))[0];
  if (up && up.amount > up.previous) out.push({ kind: "up", category: up.category, amount: up.amount, previous: up.previous });
  const down = [...rows].sort((a, b) => a.amount - a.previous - (b.amount - b.previous))[0];
  if (down && down.amount < down.previous) out.push({ kind: "down", category: down.category, amount: down.amount, previous: down.previous });

  let largest: { tx: Transaction; v: number } | null = null;
  for (const tx of data.transactions) {
    if (tx.kind !== "expense" || !containsDate(p, tx.date) || new Date(tx.date) > now) continue;
    const a = data.accounts.find((x) => x.id === tx.accountId)!;
    const v = convert(tx.amount, a.currency, base);
    if (!largest || v > largest.v) largest = { tx, v };
  }
  if (largest) out.push({ kind: "largest", name: largest.tx.name, category: data.categories.find((c) => c.id === largest.tx.categoryId), amount: round2(largest.v), date: largest.tx.date });

  if (p.unit === "month" && data.budgets.length > 0) {
    const over: Category[] = [];
    for (const b of data.budgets) {
      // A weekly budget over a month: its limit for the days of the month.
      if (budgetSpent(data, b, p, now) > limitFor(b, p)) over.push(data.categories.find((c) => c.id === b.categoryId)!);
    }
    out.push({ kind: "budgets", kept: data.budgets.length - over.length, total: data.budgets.length, over });
  }
  return out;
}

/* ---------- wishlists ---------- */

/** Sums of a set of wishlist items in the base currency (W1). Bought items count only in `bought`. */
export function wishTotals(items: WishlistItem[], base: Currency) {
  const sum = (s: WishStatus) => round2(items.filter((i) => i.status === s).reduce((a, i) => a + convert(i.price, i.currency, base), 0));
  const confirmed = sum("confirmed");
  const wish = sum("wish");
  return { confirmed, wish, open: round2(confirmed + wish), bought: sum("bought"), count: items.filter((i) => i.status !== "bought").length };
}

/**
 * Runway if you spend `amount` today (W1 decision 01.12): same formula as Home — cash and cards only,
 * average spend of the last 3 full months, no income assumed. `after` is null when there is no spend to measure.
 */
export function wishRunway(data: MockData, base: Currency, amount: number, now = new Date()) {
  const r = runway(data, base, "liquid", now);
  if (!Number.isFinite(r.months) || r.burn <= 0) return null;
  return { before: r.months, after: Math.max(0, (r.capital - amount) / r.burn), short: amount > r.capital };
}
