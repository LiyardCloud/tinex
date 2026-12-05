import type { Category, Currency } from '@/core/models';
import { type Period, shiftPeriod } from '@/lib/period';
import { budgetSpent, limitFor } from './budgets';
import { conv, currencyOf, type FinanceData, type FinanceTx, inSpan, round2 } from './data';
import { categoryBreakdown, periodTotals, previousSpan } from './stats';

export type Insight =
  | { kind: 'pace'; spent: number; projected: number; previous: number }
  | { kind: 'daily'; average: number; previous: number }
  | { kind: 'sofar'; spent: number; previous: number; days: number }
  | { kind: 'up' | 'down'; category: Category; amount: number; previous: number }
  | { kind: 'largest'; name: string; category?: Category; amount: number; date: Date }
  | { kind: 'budgets'; kept: number; total: number; over: Category[] };

/**
 * Plain facts about the period for the Insights card (AN1): pace or daily average, the category that grew and the
 * one that shrank most vs the previous period, the largest single expense, budgets kept (months only).
 * Numbers only, no text: the screen words them.
 */
export function periodInsights(data: FinanceData, p: Period, base: Currency, now: Date = new Date()): Insight[] {
  const out: Insight[] = [];
  const prevP = shiftPeriod(p, -1);
  const cur = periodTotals(data, p, base, undefined, now);
  const days = (a: Date, b: Date) => Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000));

  if (now >= p.start && now < p.end) {
    const elapsed = days(p.start, now);
    const total = days(p.start, p.end);
    // Projecting from a few days is noise (rent on the 1st × 31); before that, compare with the same days last time.
    if (cur.expense > 0 && elapsed >= Math.min(7, Math.ceil(total / 2))) {
      out.push({ kind: 'pace', spent: cur.expense, projected: round2((cur.expense / elapsed) * total), previous: periodTotals(data, prevP, base, undefined, now).expense });
    } else if (cur.expense > 0) {
      out.push({ kind: 'sofar', spent: cur.expense, previous: periodTotals(data, previousSpan(p, now), base, undefined, now).expense, days: elapsed });
    }
  } else if (cur.expense > 0) {
    const prev = periodTotals(data, prevP, base, undefined, now);
    out.push({ kind: 'daily', average: round2(cur.expense / days(p.start, p.end)), previous: round2(prev.expense / days(prevP.start, prevP.end)) });
  }

  const rows = categoryBreakdown(data, p, base, 'expense', now).filter((r) => r.previous > 0);
  const up = [...rows].sort((a, b) => b.amount - b.previous - (a.amount - a.previous))[0];
  if (up && up.amount > up.previous) out.push({ kind: 'up', category: up.category, amount: up.amount, previous: up.previous });
  const down = [...rows].sort((a, b) => a.amount - a.previous - (b.amount - b.previous))[0];
  if (down && down.amount < down.previous) out.push({ kind: 'down', category: down.category, amount: down.amount, previous: down.previous });

  let largest: { tx: FinanceTx; v: number } | null = null;
  for (const tx of data.counted) {
    if (tx.type !== 'expense' || !inSpan(p, tx.date) || tx.date > now) continue;
    const v = conv(data, tx.amount, currencyOf(data, tx.accountId, base), base);
    if (!largest || v > largest.v) largest = { tx, v };
  }
  if (largest) {
    const { tx, v } = largest;
    out.push({ kind: 'largest', name: tx.description, category: data.categories.find((c) => c.id === tx.categoryId), amount: round2(v), date: tx.date });
  }

  if (p.unit === 'month' && data.budgets.length > 0) {
    const over: Category[] = [];
    for (const b of data.budgets) {
      // A weekly budget over a month: its limit for the days of the month.
      if (budgetSpent(data, b, p, now) > limitFor(b, p)) {
        const c = data.categories.find((x) => x.id === b.categoryId);
        if (c) over.push(c);
      }
    }
    out.push({ kind: 'budgets', kept: data.budgets.length - over.length, total: data.budgets.length, over });
  }
  return out;
}
