import type { Category, Currency } from '@/core/models';
import { dateFmt } from '@/lib/date-format';
import { type Period, type PeriodKind, shiftPeriod } from '@/lib/period';
import { conv, currencyOf, type FinanceBudget, type FinanceData, inSpan, round2 } from './data';
import { previousSpan } from './stats';

/** How many plain incomes / expenses each category has (all time, transfers left out): the Categories list. */
export function categoryCounts(data: FinanceData): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of data.transactions) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1);
  return m;
}

export interface CategoryUsage {
  transactions: number;
  scheduled: number;
  /** Its budget, when it has one. */
  budget?: FinanceBudget;
}

/** What a category holds: decides «Delete» (nothing) or «Merge into…», and whether its kind can still change. */
export function categoryUsage(data: FinanceData, categoryId: string): CategoryUsage {
  return {
    transactions: data.transactions.filter((t) => t.categoryId === categoryId).length,
    scheduled: data.scheduled.filter((s) => s.categoryId === categoryId).length,
    budget: data.budgets.find((b) => b.categoryId === categoryId),
  };
}

/** Sum and number of the category's counted transactions of its kind inside `p` up to now, in base. */
export function categoryTotal(
  data: FinanceData,
  category: Pick<Category, 'id' | 'type'>,
  p: Period,
  base: Currency,
  now: Date = new Date(),
): { amount: number; count: number } {
  let amount = 0;
  let count = 0;
  for (const tx of data.counted) {
    if (tx.categoryId !== category.id || tx.type !== category.type) continue;
    if (!inSpan(p, tx.date) || tx.date > now) continue;
    amount += conv(data, tx.amount, currencyOf(data, tx.accountId, base), base);
    count++;
  }
  return { amount: round2(amount), count };
}

const SHORT: Record<PeriodKind, Intl.DateTimeFormatOptions> = {
  custom: { day: 'numeric', month: 'short' },
  week: { day: 'numeric', month: 'short' },
  month: { month: 'short' },
  quarter: { month: 'short', year: '2-digit' },
  year: { year: 'numeric' },
};

export interface CategoryPoint {
  label: string;
  value: number;
  /** The selected period (always the last point). */
  current: boolean;
  /** The period ends after the first transaction in the data (counts for the average). */
  inHistory: boolean;
}

/** The category over the last `n` periods of the selected one's unit, oldest first; the last point is `p` itself. */
export function categorySeries(
  data: FinanceData,
  category: Pick<Category, 'id' | 'type'>,
  p: Period,
  base: Currency,
  n = 12,
  now: Date = new Date(),
): CategoryPoint[] {
  const firstAt = data.transactions.reduce<Date | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const label = dateFmt(SHORT[p.unit]);
  const out: CategoryPoint[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const q = shiftPeriod(p, -i);
    out.push({
      label: label.format(q.start),
      value: categoryTotal(data, category, q, base, now).amount,
      current: i === 0,
      inHistory: !!firstAt && q.end > firstAt,
    });
  }
  return out;
}

export interface CategoryPeriodStats {
  /** Spent (expense category) or received (income) in the period — equals the last point of `series`. */
  amount: number;
  /** The same for the previous period (cut at the same point while the period is running, like Analytics). */
  previous: number;
  /** % change vs the previous period; null when the previous one had nothing. */
  delta: number | null;
  /** Average of the earlier periods of the chart that are inside the history (0 when there are none). */
  average: number;
  /** Counted transactions behind `amount`. */
  count: number;
  series: CategoryPoint[];
}

/** Everything the category page shows for a period: the card figures and the 12-period chart, from one source. */
export function categoryPeriodStats(
  data: FinanceData,
  category: Pick<Category, 'id' | 'type'>,
  p: Period,
  base: Currency,
  now: Date = new Date(),
): CategoryPeriodStats {
  const series = categorySeries(data, category, p, base, 12, now);
  const cur = categoryTotal(data, category, p, base, now);
  const previous = categoryTotal(data, category, previousSpan(p, now), base, now).amount;
  const past = series.slice(0, -1).filter((s) => s.inHistory);
  return {
    amount: cur.amount,
    previous,
    delta: previous ? ((cur.amount - previous) / previous) * 100 : null,
    average: past.length ? round2(past.reduce((s, x) => s + x.value, 0) / past.length) : 0,
    count: cur.count,
    series,
  };
}
