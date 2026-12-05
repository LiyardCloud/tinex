/**
 * Parity with the approved prototype: the seed (TNX-86) through the production transform gives the same numbers
 * in modules/finance as prototype/src/lib/finance.ts gives on the mock data. FINANCE_PARITY_OUT=<file> writes the
 * table for the epic report.
 */
import fs from 'node:fs';
import { createSeed } from '../../../prototype/src/lib/mock/seed';
import * as proto from '../../../prototype/src/lib/finance';
import { RATES_TO_UAH } from '../../../prototype/src/lib/rates';
import { periodOf } from '../../../prototype/src/lib/period';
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

const now = new Date(2026, 11, 5, 12, 0, 0);
const mock = createSeed(now);
const docs = toProduction(mock, 'uid-1', now, '1.3.0');
// The prototype's fixed rates as a per-USD table (1 USD = 41.5 UAH = 41.5 / 45.2 EUR).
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
const rows: [string, number, number][] = [];
const same = (name: string, prod: number, prototype: number, digits = 2) => {
  rows.push([name, prod, prototype]);
  expect(prod).toBeCloseTo(prototype, digits);
};

afterAll(() => {
  const out = process.env.FINANCE_PARITY_OUT;
  if (!out) return;
  const lines = ['| Число | modules/finance | прототип |', '|---|---:|---:|', ...rows.map(([n, a, b]) => `| ${n} | ${a} | ${b} |`)];
  fs.writeFileSync(out, `${lines.join('\n')}\n`);
});

describe('modules/finance = prototype on the seed', () => {
  it('Available and Total', () => {
    const a = balancesBase(data, 'UAH', now);
    const b = proto.balancesBase(mock, 'UAH', now);
    same('Available (UAH)', a.liquid, b.liquid);
    same('Total (UAH)', a.total, b.total);
  });

  it('Runway, both forecasts', () => {
    const a = runwayForecast(data, 'UAH', now);
    const b = proto.runwayForecast(mock, 'UAH', now);
    same('Runway: spend / month', a.current.burn, b.current.burn);
    same('Runway: months', a.current.months, b.current.months, 4);
    same('Runway within budgets: spend / month', a.budget.burn, b.budget.burn);
    same('Runway within budgets: months', a.budget.months, b.budget.months, 4);
    expect(a.points).toEqual(b.points);
    expect(a.current.runsOut?.getTime()).toBe(b.current.runsOut?.getTime());
  });

  it('Spent and income of the month and last month', () => {
    const a = periodTotals(data, month, 'UAH', undefined, now);
    const b = proto.periodTotals(mock, month, 'UAH', undefined, now);
    same('Spent this month', a.expense, b.expense);
    same('Income this month', a.income, b.income);
    same('Spent last month', periodTotals(data, lastMonth, 'UAH', undefined, now).expense, proto.periodTotals(mock, lastMonth, 'UAH', undefined, now).expense);
    expect(monthlySeries(data, 'UAH', 6, now)).toEqual(proto.monthlySeries(mock, 'UAH', 6, now));
  });

  it('Transfer losses of the month and last month', () => {
    same('Transfer loss this month', transferLosses(data, month, 'UAH').total, proto.transferLosses(mock, month, 'UAH').total);
    same('Transfer loss last month', transferLosses(data, lastMonth, 'UAH').total, proto.transferLosses(mock, lastMonth, 'UAH').total);
  });

  it('Category breakdown, spending chart, insights', () => {
    const strip = (r: { category: { id: string }; amount: number; previous: number; count: number }) => [r.category.id, r.amount, r.previous, r.count];
    expect(categoryBreakdown(data, month, 'UAH', 'expense', now).map(strip)).toEqual(proto.categoryBreakdown(mock, month, 'UAH', 'expense', now).map(strip));
    expect(spendingSeries(data, month, 'UAH', now)).toEqual(proto.spendingSeries(mock, month, 'UAH', now));
    expect(periodInsights(data, lastMonth, 'UAH', now).map((i) => i.kind)).toEqual(proto.periodInsights(mock, lastMonth, 'UAH', now).map((i) => i.kind));
  });

  it('Runway history', () => {
    expect(runwayHistory(data, 'UAH', now)).toEqual(proto.runwayHistory(mock, 'UAH', now));
  });

  it('Budgets', () => {
    const a = budgetProgress(data, now).map((s) => [s.budget.id, s.status, s.spent, s.left]);
    const b = proto.budgetProgress(mock, now).map((s) => [s.budget.id, s.status, s.spent, s.left]);
    expect(a).toEqual(b);
    same('Budgets: spent this month', budgetsSummary(data, 'UAH', now).spent, proto.budgetsSummary(mock, 'UAH', now).spent);
    same('Budgets: limit this month', budgetsSummary(data, 'UAH', now).limit, proto.budgetsSummary(mock, 'UAH', now).limit);
  });

  it('Scheduled and upcoming', () => {
    const a = scheduledSummary(data, 'UAH', now);
    const b = proto.scheduledSummary(mock, 'UAH', now);
    same('Scheduled: cost / month', a.perMonth, b.perMonth);
    same('Scheduled: left this month', a.leftThisMonth, b.leftThisMonth);
    const until = new Date(2027, 0, 31);
    expect(upcoming(data, until, now).map((i) => [i.name, i.date.toISOString(), i.amount])).toEqual(
      proto.upcoming(mock, until, now).map((i) => [i.name, i.date, i.amount]),
    );
  });

  it('Feed: same items in the same order', () => {
    const a = buildFeed(data, { period: month }).map((i) => (i.type === 'tx' ? i.id : `${i.id}`));
    const b = proto.buildFeed(mock, { period: month }).map((i) => i.id);
    expect(a).toEqual(b);
  });
});
