import { Hono } from 'hono';
import { breakdownTotal, buildFinanceData, categoryBreakdown, periodTotals, type FinanceData } from '@/modules/finance';
import type { Currency } from '@/core/models';
import type { Period } from '@/lib/period';
import type { AuthEnv } from '../auth';
import { ledgerOf, type V1Deps } from './deps';
import { badRequest, iso, parseQuery } from './http';
import { analyticsQuery } from './schemas';
import { DEFAULT_TIME_ZONE, localDay, previousCut, validTimeZone, zonedPeriod, zonedRange } from './time-zone';

/** A period as the answer shows it: exact instants and the local days it covers (`lastDay` inclusive). */
const span = (tz: string, p: Period) => ({ from: iso(p.start), to: iso(p.end), firstDay: localDay(tz, p.start), lastDay: localDay(tz, new Date(p.end.getTime() - 1)) });

/**
 * Spending (or income) by category in `p`, with the amount of `prev` for the change: categoryBreakdown of each
 * period (its own «previous» counts the server's zone, so the previous amounts come from `prev` itself).
 */
function byCategory(data: FinanceData, p: Period, prev: Period, base: Currency, kind: 'expense' | 'income', now: Date) {
  const cur = categoryBreakdown(data, p, base, kind, now).filter((r) => r.amount > 0);
  const old = new Map(categoryBreakdown(data, prev, base, kind, now).filter((r) => r.amount > 0).map((r) => [r.category.id, r]));
  const total = breakdownTotal(cur) || 1;
  const rows = cur.map((r) => ({ categoryId: r.category.id, name: r.category.name, amount: r.amount, previous: old.get(r.category.id)?.amount ?? 0, count: r.count }));
  for (const [id, r] of old) if (!cur.some((c) => c.category.id === id)) rows.push({ categoryId: id, name: r.category.name, amount: 0, previous: r.amount, count: 0 });
  return rows
    .sort((a, b) => b.amount - a.amount || b.previous - a.previous)
    .map((r) => ({ ...r, sharePercent: Math.round((r.amount / total) * 1000) / 10 }));
}

/**
 * /v1/analytics — the numbers of the Analytics screen, computed by modules/finance as its cards do: Spent, Income
 * and Net of the period up to now (PeriodSummaryCard: `periodTotals`), the previous period cut at the same point,
 * and spending and income by category (`categoryBreakdown`). Periods are counted in the person's time zone
 * (`timeZone`, default Europe/Kyiv), as the app counts them on the device.
 */
export function analyticsRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const q = parseQuery(c, analyticsQuery);
    const tz = q.timeZone ?? DEFAULT_TIME_ZONE;
    if (!validTimeZone(tz)) throw badRequest('timeZone: an IANA time zone such as Europe/Kyiv');
    const now = deps.now();
    const rates = await deps.rates();
    const input = await ledgerOf(deps, c).financeInput(rates.rates, deps.txCache, now, undefined, { wishes: false });
    const base = q.currency ?? input.baseCurrency;
    const data = buildFinanceData(input);

    const at = (n: number) => (q.period === 'custom' ? zonedRange(tz, q.from as string, q.to as string, n) : zonedPeriod(tz, q.period, now, n));
    const period = at(q.offset);
    const prev = previousCut(period, at(q.offset - 1), now);
    const cur = periodTotals(data, period, base, undefined, now);
    const before = periodTotals(data, prev, base, undefined, now);
    return c.json({
      currency: base,
      timeZone: tz,
      at: iso(now),
      rates: { source: rates.source },
      period: { unit: period.unit, ...span(tz, period), current: now >= period.start && now < period.end },
      spent: cur.expense,
      income: cur.income,
      net: cur.net,
      savedPercent: cur.income > 0 ? Math.round((cur.net / cur.income) * 100) : null,
      previous: { ...span(tz, prev), spent: before.expense, income: before.income, net: before.net },
      categories: {
        expense: byCategory(data, period, prev, base, 'expense', now),
        income: byCategory(data, period, prev, base, 'income', now),
      },
    });
  });

  return r;
}
