import type { Account, Budget, Category, ScheduledTransaction, Transaction } from '@/core/models';
import {
  buildFinanceData,
  categoryCounts,
  categoryPeriodStats,
  categorySeries,
  categoryTotal,
  categoryUsage,
  type FinanceInput,
} from '@/modules/finance';
import { periodOf, shiftPeriod } from '@/lib/period';

const now = new Date(2026, 11, 15, 12, 0, 0);
const T0 = new Date(2026, 0, 1);
const RATES = { USD: 1, UAH: 40, EUR: 0.8 };

const acc = (id: string, currency: Account['currency']): Account => ({
  id, userId: 'u', name: id, type: 'bank', currency, balance: 0, isDefault: false, createdAt: T0, updatedAt: T0,
});
const cat = (id: string, name: string, type: Category['type'], extra: Partial<Category> = {}): Category => ({
  id, userId: 'u', name, type, icon: 'ShoppingCart', color: '#000', isDefault: false, createdAt: T0, updatedAt: T0, ...extra,
});
let n = 0;
const tx = (categoryId: string, type: Transaction['type'], amount: number, date: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, userId: 'u', accountId: 'uah', amount, currency: 'UAH', type, categoryId, description: `tx ${n}`, date, tags: [],
  createdAt: date, updatedAt: date, ...extra,
});

const CATS = [
  cat('food', 'Products', 'expense'),
  cat('fun', 'Fun', 'expense', { icon: 'Film' }),
  cat('salary', 'Salary', 'income', { icon: 'DollarSign' }),
  cat('tout', 'Transfer Out', 'expense', { icon: 'ArrowUpRight' }),
];
const ACCOUNTS = [acc('uah', 'UAH'), acc('usd', 'USD')];
const build = (p: Partial<FinanceInput>) =>
  buildFinanceData({ accounts: ACCOUNTS, transactions: [], categories: CATS, rates: RATES, baseCurrency: 'UAH', ...p });

describe('buildFinanceData category icons', () => {
  it('resolves stored icons to v2 names once (old names, iconName first)', () => {
    const data = build({ categories: [...CATS, cat('x', 'X', 'expense', { icon: 'Home', iconName: 'Sofa' })] });
    const icon = (id: string) => data.categories.find((c) => c.id === id)!.icon;
    expect(icon('food')).toBe('ShoppingCart');
    expect(icon('fun')).toBe('Clapperboard');
    expect(icon('salary')).toBe('HandCoins');
    expect(icon('tout')).toBe('ArrowLeftRight');
    expect(icon('x')).toBe('Sofa');
  });
});

describe('categoryCounts / categoryUsage', () => {
  it('counts plain transactions per category, transfer legs left out; usage adds scheduled and the budget', () => {
    const transactions = [
      tx('food', 'expense', 10, new Date(2026, 11, 1)),
      tx('food', 'expense', 20, new Date(2026, 10, 1), { excludeFromAnalytics: true }),
      tx('tout', 'expense', 5, new Date(2026, 11, 2), { pairId: 'p' }),
    ];
    const scheduled: ScheduledTransaction[] = [
      { id: 's', userId: 'u', accountId: 'uah', type: 'expense', amount: 1, currency: 'UAH', description: 'x', categoryId: 'food', tags: [], nextDate: new Date(2027, 0, 1), recurrence: 'monthly', isActive: true, createdAt: T0, updatedAt: T0 },
    ];
    const budgets: Budget[] = [
      { id: 'b', userId: 'u', categoryId: 'food', amount: 100, period: 'month', startDate: T0, alertThreshold: 80, isActive: true, createdAt: T0, updatedAt: T0 },
    ];
    const data = build({ transactions, scheduled, budgets });
    expect(categoryCounts(data).get('food')).toBe(2);
    expect(categoryCounts(data).get('tout')).toBeUndefined();
    const used = categoryUsage(data, 'food');
    expect(used.transactions).toBe(2);
    expect(used.scheduled).toBe(1);
    expect(used.budget?.id).toBe('b');
    expect(categoryUsage(data, 'fun')).toEqual({ transactions: 0, scheduled: 0, budget: undefined });
  });
});

describe('categoryTotal / categoryPeriodStats', () => {
  const food = CATS[0];
  const transactions = [
    tx('food', 'expense', 400, new Date(2026, 9, 10)), // October
    tx('food', 'expense', 100, new Date(2026, 10, 3)), // November
    tx('food', 'expense', 10, new Date(2026, 10, 20), { accountId: 'usd', currency: 'USD' }), // 10 USD = 400 UAH
    tx('food', 'expense', 999, new Date(2026, 10, 21), { excludeFromAnalytics: true }),
    tx('food', 'income', 50, new Date(2026, 10, 22)), // a refund booked as income: not the category's kind
    tx('fun', 'expense', 70, new Date(2026, 10, 5)),
    tx('food', 'expense', 30, new Date(2026, 11, 2)), // December, before now
    tx('food', 'expense', 5000, new Date(2026, 11, 20)), // December, after now
  ];
  const data = build({ transactions });

  it('sums the category in base currency: counted, of its kind, inside the period, up to now', () => {
    const nov = shiftPeriod(periodOf('month', now), -1);
    expect(categoryTotal(data, food, nov, 'UAH', now)).toEqual({ amount: 500, count: 2 });
    expect(categoryTotal(data, food, periodOf('month', now), 'UAH', now)).toEqual({ amount: 30, count: 1 });
  });

  it('the card sum is the last chart point (acceptance: Products, November)', () => {
    const nov = shiftPeriod(periodOf('month', now), -1);
    const s = categoryPeriodStats(data, food, nov, 'UAH', now);
    expect(s.series).toHaveLength(12);
    expect(s.series[11]).toMatchObject({ current: true, value: s.amount });
    expect(s.amount).toBe(500);
    expect(s.previous).toBe(400);
    expect(s.delta).toBe(25);
    expect(s.count).toBe(2);
    expect(s.series[10].value).toBe(400);
  });

  it('average counts only earlier periods inside the history', () => {
    const nov = shiftPeriod(periodOf('month', now), -1);
    const s = categoryPeriodStats(data, food, nov, 'UAH', now);
    // History starts in October: only October is an earlier point inside it.
    expect(s.average).toBe(400);
  });

  it('the running period compares with the same part of the previous one; nothing before → delta null', () => {
    const dec = periodOf('month', now);
    const s = categoryPeriodStats(data, food, dec, 'UAH', now);
    // 1–15 Nov: only the 100 on the 3rd (the 10 USD is on the 20th).
    expect(s.previous).toBe(100);
    expect(s.delta).toBe(-70);
    const oct = shiftPeriod(dec, -2);
    expect(categoryPeriodStats(data, food, oct, 'UAH', now).delta).toBeNull();
  });

  it('series of a week moves by weeks and ends on the selected week', () => {
    const week = periodOf('week', now);
    const pts = categorySeries(data, food, week, 'UAH', 12, now);
    expect(pts).toHaveLength(12);
    expect(pts.filter((p) => p.current)).toHaveLength(1);
    expect(pts[11].current).toBe(true);
  });
});
