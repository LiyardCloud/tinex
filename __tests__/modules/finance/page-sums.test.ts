import type { Account, Category, Transaction } from '@/core/models';
import {
  accountBalanceIn,
  accountsTotal,
  balanceSplit,
  breakdownTotal,
  budgetHistoryStats,
  buildFinanceData,
  type FeedItem,
  type FinanceInput,
  type FinanceScheduled,
  scheduledAmountTotal,
  scheduledMonthlyTotal,
  scheduledPaidStats,
  scheduledRemaining,
  transferLosses,
  transfersMoved,
  WEEKS_PER_MONTH,
} from '@/modules/finance';
import { periodOf } from '@/lib/period';

// Sums the pages used to do themselves (TNX-106): Accounts, Budget, Scheduled, Analytics.
const now = new Date(2026, 11, 15, 12, 0, 0);
const T0 = new Date(2026, 0, 1);
const RATES = { USD: 1, UAH: 40, EUR: 0.8 };

const acc = (id: string, currency: Account['currency'], balance: number, extra: Partial<Account> = {}): Account => ({
  id, userId: 'u', name: id, type: 'bank', currency, balance, isDefault: false, createdAt: T0, updatedAt: T0, ...extra,
});
const cat = (id: string, name: string, type: Category['type']): Category => ({
  id, userId: 'u', name, type, icon: 'Tag', color: '#000', isDefault: false, createdAt: T0, updatedAt: T0,
});
let n = 0;
const tx = (accountId: string, type: Transaction['type'], amount: number, date: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, userId: 'u', accountId, amount, currency: 'UAH', type, categoryId: 'food', description: `tx ${n}`, date, tags: [],
  createdAt: date, updatedAt: date, ...extra,
});
const CATS = [cat('food', 'Food', 'expense'), cat('tout', 'Transfer Out', 'expense'), cat('tin', 'Transfer In', 'income')];
const build = (p: Partial<FinanceInput>) => buildFinanceData({ accounts: [], transactions: [], categories: CATS, rates: RATES, baseCurrency: 'UAH', ...p });
const pay = (id: string, accountId: string, amount: number, repeat: FinanceScheduled['repeat'], extra: Partial<FinanceScheduled> = {}): FinanceScheduled => ({
  id, kind: 'expense', name: id, amount, accountId, categoryId: 'food', nextDate: new Date(2026, 11, 20), repeat, ...extra,
});

describe('accounts', () => {
  const accounts = [acc('card', 'UAH', 1000), acc('usd', 'USD', 100.005), acc('save', 'EUR', 80, { isSaving: true }), acc('old', 'UAH', 5000, { archived: true })];
  // A future expense is already in the stored balance; it is taken back out until its date.
  const data = build({ accounts, transactions: [tx('card', 'expense', 200, new Date(2026, 11, 20))] });

  it('accountBalanceIn converts the balance at a date to the base currency, to cents', () => {
    // The balance is rounded to cents first (100.01 USD), then converted.
    expect(accountBalanceIn(data, accounts[1], 'UAH', now)).toBe(4000.4);
    expect(accountBalanceIn(data, accounts[0], 'USD', now)).toBe(30);
  });

  it('accountsTotal sums the balances in the base currency', () => {
    expect(accountsTotal(data, accounts.slice(0, 2), 'UAH', now)).toBe(1200 + 4000.4);
    expect(accountsTotal(data, [], 'UAH', now)).toBe(0);
  });

  it('balanceSplit: total, available and savings add up and match the group totals', () => {
    const split = balanceSplit(data, 'UAH', now);
    expect(split).toEqual({ total: 9200.4, liquid: 5200.4, savings: 4000 });
    expect(split.liquid).toBe(accountsTotal(data, accounts.slice(0, 2), 'UAH', now));
    expect(split.savings).toBe(accountsTotal(data, [accounts[2]], 'UAH', now));
  });
});

describe('budgetHistoryStats', () => {
  it('counts the past windows under the limit (exactly the limit is over) and averages their spend', () => {
    const history = [
      { spent: 90, limit: 100, current: false },
      { spent: 100, limit: 100, current: false },
      { spent: 120.555, limit: 100, current: false },
      { spent: 10, limit: 100, current: true },
    ];
    const r = budgetHistoryStats(history);
    expect(r.past).toHaveLength(3);
    expect(r.kept).toBe(1);
    expect(r.average).toBe(103.52);
  });

  it('no past windows → nothing kept, average 0', () => {
    expect(budgetHistoryStats([{ spent: 5, limit: 10, current: true }])).toEqual({ past: [], kept: 0, average: 0 });
  });
});

describe('scheduled', () => {
  const accounts = [acc('card', 'UAH', 0), acc('usd', 'USD', 0)];
  const data = build({ accounts });

  it('scheduledPaidStats averages only the past payments in the payment currency', () => {
    const item = (amount: number, currency: string): FeedItem => {
      const t = { ...tx('card', 'expense', amount, new Date(2026, 10, 1)), currency } as unknown as Transaction;
      return { type: 'tx', id: t.id, date: t.date, createdAt: t.date, tx: t } as FeedItem;
    };
    expect(scheduledPaidStats([item(100, 'UAH'), item(150, 'UAH'), item(5, 'USD')], 'UAH')).toEqual({ count: 2, average: 125 });
    expect(scheduledPaidStats([item(5, 'USD')], 'UAH')).toEqual({ count: 0, average: 0 });
  });

  it('scheduledRemaining: dates until the end and their cost; null without an end date', () => {
    const r = scheduledRemaining(pay('rent', 'card', 1000.5, 'monthly', { endDate: new Date(2027, 2, 20) }), now);
    expect(r?.dates.map((d) => d.getMonth())).toEqual([11, 0, 1, 2]);
    expect(r?.amount).toBe(4002);
    expect(scheduledRemaining(pay('gym', 'card', 500, 'monthly'), now)).toBeNull();
  });

  it('scheduledMonthlyTotal sums a month of each payment in the base currency', () => {
    // 1000 UAH a month + 10 USD a week (365.25 / 12 / 7 weeks a month) in UAH; a one-off counts nothing.
    const list = [pay('rent', 'card', 1000, 'monthly'), pay('sub', 'usd', 10, 'weekly'), pay('once', 'card', 9999, 'once')];
    expect(WEEKS_PER_MONTH).toBeCloseTo(4.348, 3);
    expect(scheduledMonthlyTotal(data, list, 'UAH')).toBe(1000 + 1739.29);
    expect(scheduledMonthlyTotal(data, [list[1]], 'USD')).toBe(43.48);
    expect(scheduledMonthlyTotal(data, [], 'UAH')).toBe(0);
  });

  it('scheduledAmountTotal counts each payment once, whatever its repeat', () => {
    const list = [pay('a', 'card', 300, 'once'), pay('b', 'usd', 2.5, 'yearly'), pay('c', 'card', 50, 'weekly')];
    expect(scheduledAmountTotal(data, list, 'UAH')).toBe(300 + 100 + 50);
  });
});

describe('analytics sums', () => {
  it('breakdownTotal adds the rows, to cents', () => {
    expect(breakdownTotal([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3);
    expect(breakdownTotal([])).toBe(0);
  });

  it('transfersMoved sums what the transfers sent, in the base currency', () => {
    const accounts = [acc('usd', 'USD', 0), acc('uah', 'UAH', 0)];
    const d = new Date(2026, 11, 3);
    const transactions = [
      tx('usd', 'expense', 100, d, { categoryId: 'tout', pairId: 'p1', marketRate: 40 }),
      tx('uah', 'income', 3900, d, { categoryId: 'tin', pairId: 'p1' }),
      tx('uah', 'expense', 500, d, { categoryId: 'tout', pairId: 'p2' }),
      tx('usd', 'income', 12.5, d, { categoryId: 'tin', pairId: 'p2' }),
    ];
    const data = build({ accounts, transactions });
    const { items } = transferLosses(data, periodOf('month', now), 'UAH');
    expect(items).toHaveLength(2);
    expect(transfersMoved(data, items, 'UAH')).toBe(4000 + 500);
    expect(transfersMoved(data, items, 'USD')).toBe(100 + 12.5);
  });
});
