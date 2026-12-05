/**
 * Landing demo data (TNX-99): a small static household in dollars for the signed-out `/welcome` preview.
 * Names and amounts come from the prototype seed (prototype/src/lib/mock/seed.ts) with the hryvnia amounts
 * converted once at the prototype rate (41.5 UAH per USD), like its `inDollars`; the EUR savings account stays
 * in euros to show that currencies mix. No Firebase, no network: rates are the fallback table.
 *
 * Dates are relative to `now`. This month's entries are kept inside the current month (an early date is moved
 * to the 1st), so the budget rings and «Needs attention» look the same on any day.
 */
import type { Account, Budget, Category, Currency, ScheduledTransaction, Transaction } from '@/core/models';
import type { FinanceInput } from '@/modules/finance';
import { getFallbackRates } from '@/shared/services/currencyService';

export const DEMO_BASE: Currency = 'USD';

const USER = 'demo';
const T0 = new Date(2026, 0, 1);
const DAY = 86_400_000;

type AccountSeed = Pick<Account, 'id' | 'name' | 'type' | 'currency' | 'balance' | 'color'> & Partial<Pick<Account, 'isDefault' | 'isSaving'>>;

const ACCOUNTS: AccountSeed[] = [
  { id: 'acc-mono', name: 'Mono Black', type: 'bank', currency: 'USD', balance: 1284.36, color: '#6366f1', isDefault: true },
  { id: 'acc-cash', name: 'Cash', type: 'cash', currency: 'USD', balance: 64.2, color: '#10b981' },
  { id: 'acc-usd', name: 'Wise USD', type: 'bank', currency: 'USD', balance: 1862.4, color: '#0ea5e9' },
  { id: 'acc-eur', name: 'EUR savings', type: 'bank', currency: 'EUR', balance: 3940, color: '#f59e0b', isSaving: true },
  { id: 'acc-inv', name: 'Broker', type: 'investment', currency: 'USD', balance: 4200, color: '#a855f7', isSaving: true },
];

// [id, name, type, v2 icon, colour]
const CATEGORIES: [string, string, Category['type'], string, string][] = [
  ['cat-groceries', 'Groceries', 'expense', 'ShoppingCart', '#22c55e'],
  ['cat-cafe', 'Cafes', 'expense', 'Coffee', '#f97316'],
  ['cat-transport', 'Transport', 'expense', 'Bus', '#0ea5e9'],
  ['cat-rent', 'Rent', 'expense', 'House', '#ef4444'],
  ['cat-utilities', 'Utilities', 'expense', 'Zap', '#eab308'],
  ['cat-subs', 'Subscriptions', 'expense', 'Repeat', '#8b5cf6'],
  ['cat-health', 'Health', 'expense', 'HeartPulse', '#ec4899'],
  ['cat-fun', 'Entertainment', 'expense', 'Clapperboard', '#14b8a6'],
  ['cat-shopping', 'Shopping', 'expense', 'ShoppingBag', '#f43f5e'],
  ['cat-salary', 'Salary', 'income', 'Briefcase', '#16a34a'],
  ['cat-freelance', 'Freelance', 'income', 'Laptop', '#2563eb'],
  ['cat-cashback', 'Cashback', 'income', 'Percent', '#65a30d'],
];

// [when, hour, account, type, amount, category, name]; `when` is days ago (this month) or day of month (last month).
type TxSeed = [number, number, string, Transaction['type'], number, string, string];

/** This month: Groceries ≈64% of the limit, Cafes 86% (near), Transport 108% (over). */
const THIS_MONTH: TxSeed[] = [
  [40, 9, 'acc-mono', 'expense', 385.54, 'cat-rent', 'Rent'],
  [38, 11, 'acc-usd', 'income', 1400, 'cat-salary', 'Salary'],
  [36, 8, 'acc-usd', 'expense', 10.99, 'cat-subs', 'Spotify'],
  [14, 19, 'acc-mono', 'expense', 55.9, 'cat-utilities', 'Utilities'],
  [10, 8, 'acc-mono', 'expense', 2.39, 'cat-subs', 'iCloud+'],
  [6, 12, 'acc-mono', 'income', 6.2, 'cat-cashback', 'Cashback'],
  [13, 18, 'acc-mono', 'expense', 34.12, 'cat-groceries', 'Silpo'],
  [11, 19, 'acc-mono', 'expense', 21.4, 'cat-groceries', 'ATB'],
  [8, 17, 'acc-mono', 'expense', 43.75, 'cat-groceries', 'Novus'],
  [6, 20, 'acc-mono', 'expense', 18.9, 'cat-groceries', 'Fora'],
  [3, 18, 'acc-mono', 'expense', 29.64, 'cat-groceries', 'Silpo'],
  [1, 19, 'acc-mono', 'expense', 37.2, 'cat-groceries', 'ATB'],
  [12, 9, 'acc-mono', 'expense', 6.8, 'cat-cafe', 'Aroma Kava'],
  [10, 10, 'acc-mono', 'expense', 9.45, 'cat-cafe', 'Lviv Croissants'],
  [9, 15, 'acc-mono', 'expense', 7.9, 'cat-cafe', 'Blue Cup'],
  [7, 9, 'acc-mono', 'expense', 5.6, 'cat-cafe', 'Aroma Kava'],
  [5, 11, 'acc-mono', 'expense', 10.15, 'cat-cafe', 'Lviv Croissants'],
  [4, 16, 'acc-mono', 'expense', 8.3, 'cat-cafe', 'Blue Cup'],
  [3, 8, 'acc-cash', 'expense', 3.2, 'cat-cafe', 'Coffee stand'],
  [2, 10, 'acc-cash', 'expense', 4.1, 'cat-cafe', 'Bakery'],
  [0, 8, 'acc-mono', 'expense', 4.7, 'cat-cafe', 'Aroma Kava'],
  [12, 22, 'acc-mono', 'expense', 8.4, 'cat-transport', 'Uklon'],
  [9, 8, 'acc-mono', 'expense', 6.95, 'cat-transport', 'Bolt'],
  [8, 8, 'acc-mono', 'expense', 4.82, 'cat-transport', 'Metro top-up'],
  [6, 23, 'acc-mono', 'expense', 9.1, 'cat-transport', 'Uklon'],
  [4, 9, 'acc-mono', 'expense', 7.35, 'cat-transport', 'Bolt'],
  [2, 8, 'acc-cash', 'expense', 0.72, 'cat-transport', 'Bus ticket'],
  [1, 22, 'acc-mono', 'expense', 9.2, 'cat-transport', 'Uklon'],
  [0, 8, 'acc-mono', 'expense', 5.56, 'cat-transport', 'Bolt'],
  [5, 20, 'acc-mono', 'expense', 7.8, 'cat-fun', 'Cinema'],
  [7, 14, 'acc-usd', 'expense', 34.99, 'cat-shopping', 'Amazon'],
];

const LAST_MONTH: TxSeed[] = [
  [1, 9, 'acc-mono', 'expense', 385.54, 'cat-rent', 'Rent'],
  [3, 11, 'acc-usd', 'income', 1400, 'cat-salary', 'Salary'],
  [5, 8, 'acc-usd', 'expense', 10.99, 'cat-subs', 'Spotify'],
  [9, 15, 'acc-usd', 'income', 640, 'cat-freelance', 'Upwork'],
  [12, 19, 'acc-mono', 'expense', 61.35, 'cat-utilities', 'Utilities'],
  [18, 8, 'acc-usd', 'expense', 15.49, 'cat-subs', 'Netflix'],
  [22, 8, 'acc-mono', 'expense', 2.39, 'cat-subs', 'iCloud+'],
  [28, 12, 'acc-mono', 'income', 5.1, 'cat-cashback', 'Cashback'],
  [2, 18, 'acc-mono', 'expense', 38.6, 'cat-groceries', 'Silpo'],
  [8, 19, 'acc-mono', 'expense', 26.15, 'cat-groceries', 'ATB'],
  [14, 18, 'acc-mono', 'expense', 41.3, 'cat-groceries', 'Novus'],
  [20, 17, 'acc-mono', 'expense', 33.8, 'cat-groceries', 'Fora'],
  [26, 18, 'acc-mono', 'expense', 29.45, 'cat-groceries', 'Silpo'],
  [6, 9, 'acc-mono', 'expense', 7.25, 'cat-cafe', 'Aroma Kava'],
  [13, 10, 'acc-mono', 'expense', 9.8, 'cat-cafe', 'Lviv Croissants'],
  [19, 15, 'acc-mono', 'expense', 6.4, 'cat-cafe', 'Blue Cup'],
  [24, 9, 'acc-cash', 'expense', 3.6, 'cat-cafe', 'Bakery'],
  [7, 8, 'acc-mono', 'expense', 7.9, 'cat-transport', 'Bolt'],
  [16, 22, 'acc-mono', 'expense', 8.75, 'cat-transport', 'Uklon'],
  [23, 8, 'acc-mono', 'expense', 4.82, 'cat-transport', 'Metro top-up'],
  [10, 11, 'acc-mono', 'expense', 12.4, 'cat-health', 'Pharmacy'],
  [21, 20, 'acc-mono', 'expense', 28.9, 'cat-fun', 'Concert tickets'],
];

// [id, category, monthly limit in USD]
const BUDGETS: [string, string, number][] = [
  ['bud-groceries', 'cat-groceries', 289.16],
  ['bud-cafe', 'cat-cafe', 70],
  ['bud-transport', 'cat-transport', 48.19],
];

/** The inputs of `buildFinanceData` for the landing preview, dated around `now`. */
export function demoFinanceInput(now: Date = new Date()): FinanceInput {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const currencyOf = (accountId: string) => ACCOUNTS.find((a) => a.id === accountId)?.currency ?? DEMO_BASE;

  const tx = (id: string, date: Date, [, , accountId, type, amount, categoryId, description]: TxSeed): Transaction => ({
    id,
    userId: USER,
    accountId,
    amount,
    currency: currencyOf(accountId),
    type,
    categoryId,
    description,
    date,
    tags: [],
    createdAt: date,
    updatedAt: date,
  });

  const thisMonth = THIS_MONTH.map((s, i) => {
    const d = new Date(now.getTime() - s[0] * DAY);
    d.setHours(s[1], i % 60, 0, 0);
    // Keep the entry in the current month and never in the future.
    const t = Math.min(Math.max(d.getTime(), monthStart.getTime() + i * 60_000), now.getTime());
    return tx(`demo-tx-${i + 1}`, new Date(t), s);
  });
  const lastMonth = LAST_MONTH.map((s, i) =>
    tx(`demo-tx-prev-${i + 1}`, new Date(prevMonth.getFullYear(), prevMonth.getMonth(), s[0], s[1], (i * 7) % 60), s),
  );

  const nextOf = (day: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), day, 9, 0);
    if (d <= now) d.setMonth(d.getMonth() + 1);
    return d;
  };
  const daysFrom = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 9, 0);
  const sched = (
    id: string,
    type: 'income' | 'expense',
    description: string,
    amount: number,
    accountId: string,
    categoryId: string,
    nextDate: Date,
    recurrence: ScheduledTransaction['recurrence'],
  ): ScheduledTransaction => ({
    id,
    userId: USER,
    accountId,
    type,
    amount,
    currency: currencyOf(accountId),
    description,
    categoryId,
    tags: [],
    nextDate,
    recurrence,
    isActive: true,
    createdAt: T0,
    updatedAt: T0,
  });

  return {
    accounts: ACCOUNTS.map((a) => ({ isDefault: false, ...a, userId: USER, createdAt: T0, updatedAt: T0 })),
    categories: CATEGORIES.map(([id, name, type, icon, color]) => ({
      id,
      userId: USER,
      name,
      type,
      icon,
      iconName: icon,
      color,
      isDefault: false,
      createdAt: T0,
      updatedAt: T0,
    })),
    transactions: [...thisMonth, ...lastMonth],
    budgets: BUDGETS.map(
      ([id, categoryId, amount]): Budget => ({
        id,
        userId: USER,
        categoryId,
        amount,
        currency: DEMO_BASE,
        period: 'month',
        startDate: T0,
        alertThreshold: 80,
        isActive: true,
        createdAt: T0,
        updatedAt: T0,
      }),
    ),
    scheduled: [
      sched('sch-rent', 'expense', 'Rent', 385.54, 'acc-mono', 'cat-rent', nextOf(1), 'monthly'),
      sched('sch-salary', 'income', 'Salary', 1400, 'acc-usd', 'cat-salary', nextOf(3), 'monthly'),
      sched('sch-spotify', 'expense', 'Spotify', 10.99, 'acc-usd', 'cat-subs', nextOf(5), 'monthly'),
      sched('sch-netflix', 'expense', 'Netflix', 15.49, 'acc-usd', 'cat-subs', nextOf(18), 'monthly'),
      // Weekly, two days out: «Needs attention» always has a payment in the next 7 days.
      sched('sch-yoga', 'expense', 'Yoga class', 8.43, 'acc-mono', 'cat-health', daysFrom(2), 'weekly'),
      sched('sch-dentist', 'expense', 'Dentist', 67.47, 'acc-mono', 'cat-health', daysFrom(9), 'once'),
    ],
    rates: getFallbackRates(),
    baseCurrency: DEMO_BASE,
  };
}
