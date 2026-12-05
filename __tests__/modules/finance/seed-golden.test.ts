/**
 * Golden numbers on the seed: modules/finance on the emulator seed (scripts/seed-emulator) at a fixed date.
 * The snapshot was written in the same run as the old parity test (modules/finance = approved prototype,
 * tag prototype-v2-final), so it holds the prototype's numbers. A change here means a calculation changed:
 * check it on purpose before updating the snapshot (`npx jest -u`).
 */
import { createSeed } from '../../../scripts/seed-emulator/mock/seed';
import { RATES_TO_UAH } from '../../../scripts/seed-emulator/mock/rates';
import { toProduction } from '../../../scripts/seed-emulator/transform';
import type { Account, Budget, Category, ScheduledTransaction, Transaction } from '@/core/models';
import {
  balancesBase,
  budgetProgress,
  budgetsSummary,
  buildFeed,
  buildFinanceData,
  categoryBreakdown,
  monthlySeries,
  periodInsights,
  periodTotals,
  runwayForecast,
  runwayHistory,
  scheduledSummary,
  spendingSeries,
  transferLosses,
  upcoming,
} from '@/modules/finance';
import { periodOf } from '@/lib/period';

const now = new Date(2026, 11, 5, 12, 0, 0);
const docs = toProduction(createSeed(now), 'uid-1', now, '1.3.0');
// The seed's fixed rates as a per-USD table (1 USD = 41.5 UAH = 41.5 / 45.2 EUR).
const rates = { USD: 1, UAH: RATES_TO_UAH.USD / RATES_TO_UAH.UAH, EUR: RATES_TO_UAH.USD / RATES_TO_UAH.EUR };

const data = buildFinanceData({
  accounts: docs.accounts as unknown as Account[],
  transactions: docs.transactions as unknown as Transaction[],
  categories: docs.categories as unknown as Category[],
  budgets: docs.budgets as unknown as Budget[],
  scheduled: docs.scheduledTransactions as unknown as ScheduledTransaction[],
  rates,
  baseCurrency: 'UAH',
});

const month = periodOf('month', now);
const lastMonth = { unit: 'month' as const, start: new Date(2026, 10, 1), end: new Date(2026, 11, 1) };
const round = (n: number, digits = 2) => Number(n.toFixed(digits));

describe('modules/finance golden numbers on the seed', () => {
  it('Available and Total', () => {
    const a = balancesBase(data, 'UAH', now);
    expect({ available: round(a.liquid), total: round(a.total) }).toMatchSnapshot();
  });

  it('Runway, both forecasts', () => {
    const a = runwayForecast(data, 'UAH', now);
    expect({
      burn: round(a.current.burn),
      months: round(a.current.months, 4),
      budgetBurn: round(a.budget.burn),
      budgetMonths: round(a.budget.months, 4),
      runsOut: a.current.runsOut?.toISOString() ?? null,
      points: a.points,
    }).toMatchSnapshot();
  });

  it('Spent and income of the month and last month', () => {
    const a = periodTotals(data, month, 'UAH', undefined, now);
    expect({
      spent: round(a.expense),
      income: round(a.income),
      spentLastMonth: round(periodTotals(data, lastMonth, 'UAH', undefined, now).expense),
      monthly: monthlySeries(data, 'UAH', 6, now),
    }).toMatchSnapshot();
  });

  it('Transfer losses of the month and last month', () => {
    expect({ month: round(transferLosses(data, month, 'UAH').total), lastMonth: round(transferLosses(data, lastMonth, 'UAH').total) }).toMatchSnapshot();
  });

  it('Category breakdown, spending chart, insights', () => {
    expect({
      breakdown: categoryBreakdown(data, month, 'UAH', 'expense', now).map((r) => [r.category.id, r.amount, r.previous, r.count]),
      spending: spendingSeries(data, month, 'UAH', now),
      insights: periodInsights(data, lastMonth, 'UAH', now).map((i) => i.kind),
    }).toMatchSnapshot();
  });

  it('Runway history', () => {
    expect(runwayHistory(data, 'UAH', now)).toMatchSnapshot();
  });

  it('Budgets', () => {
    const s = budgetsSummary(data, 'UAH', now);
    expect({
      rows: budgetProgress(data, now).map((b) => [b.budget.id, b.status, b.spent, b.left]),
      spent: round(s.spent),
      limit: round(s.limit),
    }).toMatchSnapshot();
  });

  it('Scheduled and upcoming', () => {
    const a = scheduledSummary(data, 'UAH', now);
    const until = new Date(2027, 0, 31);
    expect({
      perMonth: round(a.perMonth),
      leftThisMonth: round(a.leftThisMonth),
      upcoming: upcoming(data, until, now).map((i) => [i.name, i.date.toISOString(), i.amount]),
    }).toMatchSnapshot();
  });

  it('Feed: items in order', () => {
    expect(buildFeed(data, { period: month }).map((i) => i.id)).toMatchSnapshot();
  });
});
