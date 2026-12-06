import { Hono } from 'hono';
import {
  accountBalance,
  activeAccounts,
  balancesBase,
  budgetProgress,
  conv,
  isLiquid,
  periodTotals,
  round2,
  runwayForecast,
} from '@/modules/finance';
import { periodOf, type Period } from '@/lib/period';
import type { AuthEnv } from '../auth';
import { financeOf, ledgerOf, type V1Deps } from './deps';
import { iso, parseQuery } from './http';
import { summaryQuery } from './schemas';

const finite = (n: number) => (Number.isFinite(n) ? n : null);

/**
 * /v1/summary — the numbers on Home, computed by modules/finance exactly as the Home widgets do: Available and
 * Total, each active account's balance now, income and spending of the period (this month unless `from` / `to`),
 * budgets with their state, Runway. Money is in the base currency (`?currency=` to pick another).
 */
export function summaryRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const q = parseQuery(c, summaryQuery);
    const { data, base: userBase, rates, now } = await financeOf(deps, ledgerOf(deps, c));
    const base = q.currency ?? userBase;
    const period: Period = q.from && q.to ? { unit: 'custom', start: q.from, end: q.to } : periodOf('month', now);
    const bal = balancesBase(data, base, now);
    const totals = periodTotals(data, period, base, undefined, now);
    const runway = runwayForecast(data, base, now);
    return c.json({
      currency: base,
      at: iso(now),
      rates: { source: rates.source },
      available: round2(bal.liquid),
      total: round2(bal.total),
      accounts: activeAccounts(data).map((a) => {
        const balance = accountBalance(data, a, now);
        return { id: a.id, name: a.name, currency: a.currency, balance, balanceInCurrency: round2(conv(data, balance, a.currency, base)), available: isLiquid(a) };
      }),
      period: {
        from: iso(period.start),
        to: iso(period.end),
        income: round2(totals.income),
        spent: round2(totals.expense),
        net: round2(totals.income - totals.expense),
      },
      budgets: budgetProgress(data, now).map((b) => ({
        id: b.budget.id,
        categoryId: b.budget.categoryId,
        category: b.category?.name ?? null,
        period: b.budget.period,
        currency: b.budget.currency,
        limit: b.budget.limit,
        spent: round2(b.spent),
        left: round2(b.left),
        status: b.status,
        from: iso(b.window.start),
        to: iso(b.window.end),
      })),
      runway: {
        months: finite(round2(runway.current.months)),
        monthlySpend: round2(runway.current.burn),
        runsOut: iso(runway.current.runsOut),
        withBudgets: { months: finite(round2(runway.budget.months)), monthlySpend: round2(runway.budget.burn), runsOut: iso(runway.budget.runsOut) },
      },
    });
  });

  return r;
}
