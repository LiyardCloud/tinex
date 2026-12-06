import type { Category, Currency } from '@/core/models';
import { dateFmt } from '@/lib/date-format';
import { type Period, periodOf, shiftPeriod } from '@/lib/period';
import { conv, currencyOf, type FinanceBudget, type FinanceData, inSpan, round2 } from './data';
import { WEEKS_PER_MONTH } from './scheduled';

const DAY = 86_400_000;

/** The budget's window that contains `at`: the calendar month, or the Monday-to-Sunday week. */
export const budgetWindow = (b: Pick<FinanceBudget, 'period'>, at: Date = new Date()): Period => periodOf(b.period, at);

/** A weekly limit as a monthly one (×4.35): for Runway and «within budgets». */
export const monthlyLimit = (b: Pick<FinanceBudget, 'period' | 'limit'>) => (b.period === 'week' ? b.limit * WEEKS_PER_MONTH : b.limit);

/** Limit for any span: a weekly budget over a month counts days / 7 weeks. */
export const limitFor = (b: Pick<FinanceBudget, 'period' | 'limit'>, p: Period) => {
  if (b.period === p.unit) return b.limit;
  const days = (p.end.getTime() - p.start.getTime()) / DAY;
  return b.period === 'week' ? (b.limit * days) / 7 : (b.limit * days) / (365.25 / 12);
};

/** Spent in the budget's category inside `p` up to `cutoff`, in the budget's currency. */
export function budgetSpent(data: FinanceData, b: FinanceBudget, p: Period, cutoff: Date = new Date()): number {
  let spent = 0;
  for (const tx of data.counted) {
    if (tx.categoryId !== b.categoryId || tx.type !== 'expense' || !inSpan(p, tx.date) || tx.date > cutoff) continue;
    spent += conv(data, tx.amount, currencyOf(data, tx.accountId, b.currency), b.currency);
  }
  return round2(spent);
}

/**
 * over: past the limit. ahead: spent more than 10 points above the share of the period gone
 * (the «today» mark on the bar). near: 80%+ but on pace. ok: the rest.
 */
export type BudgetStatus = 'over' | 'ahead' | 'near' | 'ok';

export interface BudgetState {
  budget: FinanceBudget;
  category: Category | undefined;
  window: Period;
  spent: number;
  ratio: number;
  /** Share of the window already gone, 0–1: where the «today» mark sits. */
  pace: number;
  left: number;
  /** Days left including today. */
  daysLeft: number;
  /** What can still be spent per day to stay within. */
  perDay: number;
  status: BudgetStatus;
}

const STATUS_ORDER: Record<BudgetStatus, number> = { over: 0, ahead: 1, near: 2, ok: 3 };

export function budgetState(data: FinanceData, b: FinanceBudget, now: Date = new Date()): BudgetState {
  const window = budgetWindow(b, now);
  const spent = budgetSpent(data, b, window, now);
  const ratio = b.limit > 0 ? spent / b.limit : 0;
  const span = window.end.getTime() - window.start.getTime();
  const pace = Math.min(1, Math.max(0, (now.getTime() - window.start.getTime()) / span));
  const daysLeft = Math.max(1, Math.ceil((window.end.getTime() - now.getTime()) / DAY));
  const left = round2(b.limit - spent);
  const status: BudgetStatus = ratio >= 1 ? 'over' : ratio > pace + 0.1 ? 'ahead' : ratio >= 0.8 ? 'near' : 'ok';
  return {
    budget: b,
    category: data.categories.find((c) => c.id === b.categoryId),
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
export function budgetProgress(data: FinanceData, now: Date = new Date()): BudgetState[] {
  return data.budgets
    .map((b) => budgetState(data, b, now))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.ratio - a.ratio);
}

/** All budgets for the current month in the base currency; weekly limits count days / 7 weeks of the month. */
export function budgetsSummary(data: FinanceData, base: Currency, now: Date = new Date()) {
  const month = periodOf('month', now);
  let limit = 0;
  let spent = 0;
  for (const b of data.budgets) {
    limit += conv(data, limitFor(b, month), b.currency, base);
    spent += conv(data, budgetSpent(data, b, month, now), b.currency, base);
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
export function budgetHistory(data: FinanceData, b: FinanceBudget, n = 12, now: Date = new Date()) {
  const firstAt = data.transactions.reduce<Date | null>((m, t) => (!m || t.date < m ? t.date : m), null) ?? now;
  const current = budgetWindow(b, now);
  const label = dateFmt(b.period === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' });
  const out: { label: string; spent: number; limit: number; current: boolean }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const p = shiftPeriod(current, -i);
    if (p.end <= firstAt) continue;
    out.push({ label: label.format(p.start), spent: budgetSpent(data, b, p, now), limit: b.limit, current: i === 0 });
  }
  return out;
}

/** Average spend of a category per budget window over the 3 full months before now (dialog hint). */
export function categoryAverage(data: FinanceData, categoryId: string, period: FinanceBudget['period'], currency: Currency, now: Date = new Date()): number {
  const from = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  const to = new Date(now.getFullYear(), now.getMonth(), 1);
  let sum = 0;
  for (const tx of data.counted) {
    if (tx.categoryId !== categoryId || tx.type !== 'expense') continue;
    if (tx.date < from || tx.date >= to) continue;
    sum += conv(data, tx.amount, currencyOf(data, tx.accountId, currency), currency);
  }
  const perMonth = sum / 3;
  return round2(period === 'week' ? perMonth / WEEKS_PER_MONTH : perMonth);
}

/** Past windows of a budget history: how many stayed under the limit and the average spend (budget page). */
export function budgetHistoryStats(history: { spent: number; limit: number; current: boolean }[]) {
  const past = history.filter((h) => !h.current);
  // Kept = stayed under the limit; spending exactly the limit counts as over, like the status line.
  const kept = past.filter((h) => h.spent < h.limit).length;
  const average = past.length ? round2(past.reduce((a, h) => a + h.spent, 0) / past.length) : 0;
  return { past, kept, average };
}
