import type { Category, Currency } from '@/core/models';
import { dateFmt } from '@/lib/date-format';
import { barUnit, dayKey, type Period, shiftPeriod } from '@/lib/period';
import { accountBalance } from './accounts';
import { conv, currencyOf, type FinanceData, inSpan, round2 } from './data';

/**
 * What to compare a period with. A finished period: the whole previous one. The current period: the previous one
 * cut at the same point (1–5 Dec vs 1–5 Nov), else day 1 of a month always looks like a huge drop.
 */
export function previousSpan(p: Period, now: Date = new Date()): Period {
  const prev = shiftPeriod(p, -1);
  if (!(now >= p.start && now < p.end)) return prev;
  const end = new Date(prev.start.getTime() + (now.getTime() - p.start.getTime()));
  return { ...prev, end: end < prev.end ? end : prev.end };
}

/** Income, spent and net in the period up to now. With an account: in its currency, else in base. */
export function periodTotals(data: FinanceData, p: Period, base: Currency, accountId?: string, now: Date = new Date()) {
  let income = 0;
  let expense = 0;
  for (const tx of data.counted) {
    if (accountId && tx.accountId !== accountId) continue;
    if (!inSpan(p, tx.date) || tx.date > now) continue;
    const v = accountId ? tx.amount : conv(data, tx.amount, currencyOf(data, tx.accountId, base), base);
    if (tx.type === 'income') income += v;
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

/** Every category with money in the period or the previous one (not top-5), with the previous amount for the delta. */
export function categoryBreakdown(
  data: FinanceData,
  p: Period,
  base: Currency,
  kind: 'expense' | 'income' = 'expense',
  now: Date = new Date(),
): CategoryRow[] {
  const prev = previousSpan(p, now);
  const cur = new Map<string, { amount: number; count: number }>();
  const old = new Map<string, number>();
  for (const tx of data.counted) {
    if (tx.type !== kind || tx.date > now) continue;
    const v = conv(data, tx.amount, currencyOf(data, tx.accountId, base), base);
    if (inSpan(p, tx.date)) {
      const c = cur.get(tx.categoryId) ?? { amount: 0, count: 0 };
      cur.set(tx.categoryId, { amount: c.amount + v, count: c.count + 1 });
    } else if (inSpan(prev, tx.date)) {
      old.set(tx.categoryId, (old.get(tx.categoryId) ?? 0) + v);
    }
  }
  const total = [...cur.values()].reduce((s, c) => s + c.amount, 0) || 1;
  return data.categories
    .filter((c) => c.type === kind && !data.transferCategoryIds.has(c.id) && (cur.has(c.id) || old.has(c.id)))
    .map((category) => {
      const c = cur.get(category.id) ?? { amount: 0, count: 0 };
      return { category, amount: round2(c.amount), previous: round2(old.get(category.id) ?? 0), share: c.amount / total, count: c.count };
    })
    .sort((a, b) => b.amount - a.amount || b.previous - a.previous);
}

/** Income and spent per month for the last n months, oldest first. */
export function monthlySeries(data: FinanceData, base: Currency, n = 6, now: Date = new Date()) {
  const label = dateFmt({ month: 'short' });
  const out: { key: string; label: string; income: number; expense: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const p: Period = { unit: 'month', start, end: new Date(start.getFullYear(), start.getMonth() + 1, 1) };
    const t = periodTotals(data, p, base, undefined, now);
    out.push({ key: dayKey(start), label: label.format(start), income: t.income, expense: t.expense });
  }
  return out;
}

/** End-of-day balance for every day in [start, end) up to now: in the account currency, or in base for all accounts. */
export function balanceSeries(data: FinanceData, base: Currency, start: Date, end: Date, accountId?: string, now: Date = new Date()) {
  const accounts = accountId ? data.accounts.filter((a) => a.id === accountId) : data.accounts.filter((a) => !a.archived);
  const last = end < now ? end : now;
  const label = dateFmt({ day: 'numeric', month: 'short' });
  const out: { key: string; label: string; value: number }[] = [];
  const d = new Date(start);
  while (d < last) {
    const eod = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
    const at = eod > now ? now : eod;
    let v = 0;
    for (const a of accounts) v += accountId ? accountBalance(data, a, at) : conv(data, accountBalance(data, a, at), a.currency, base);
    out.push({ key: dayKey(d), label: label.format(d), value: round2(v) });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export interface Bucket {
  start: Date;
  end: Date;
  label: string;
}

/** Bars of the spending chart: ≤62 days by day, ≤200 by week, longer by month (`barUnit`). */
export function bucketsOf(p: Period): Bucket[] {
  const out: Bucket[] = [];
  const day = dateFmt({ day: 'numeric', month: 'short' });
  const month = dateFmt({ month: 'short' });
  const weekday = dateFmt({ weekday: 'short' });
  const step = barUnit(p);
  const d = new Date(p.start);
  while (d < p.end) {
    const start = new Date(d);
    if (step === 'month') d.setMonth(d.getMonth() + 1);
    else d.setDate(d.getDate() + (step === 'week' ? 7 : 1));
    const end = d < p.end ? new Date(d) : new Date(p.end);
    const label = step === 'month' ? month.format(start) : p.unit === 'week' ? weekday.format(start) : day.format(start);
    out.push({ start, end, label });
  }
  return out;
}

export { barUnit };

export interface SpendingPoint {
  label: string;
  /** null = still in the future (no bar). */
  spent: number | null;
  /** Same bar of the previous period (e.g. the 5th of last month). */
  previous: number | null;
}

/** Spending per bar in the period, next to the same bar of the previous period. */
export function spendingSeries(data: FinanceData, p: Period, base: Currency, now: Date = new Date()): SpendingPoint[] {
  const cur = bucketsOf(p);
  const prev = bucketsOf(shiftPeriod(p, -1));
  const sum = (b: Bucket) => {
    let s = 0;
    for (const tx of data.counted) {
      if (tx.type !== 'expense') continue;
      if (tx.date < b.start || tx.date >= b.end || tx.date > now) continue;
      s += conv(data, tx.amount, currencyOf(data, tx.accountId, base), base);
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

/** The amounts of a category breakdown together (the card total). */
export const breakdownTotal = (rows: Pick<CategoryRow, 'amount'>[]) => round2(rows.reduce((s, r) => s + r.amount, 0));
