import type { Account, Budget, Category, ScheduledTransaction, Transaction } from '@/core/models';
import {
  accountBalance,
  activeAccounts,
  availableBalance,
  byAccountUse,
  balancesBase,
  budgetState,
  budgetsSummary,
  buildFeed,
  buildFinanceData,
  type FinanceInput,
  type FinanceWish,
  groupByDay,
  nextOccurrence,
  occurrences,
  periodTotals,
  pickableCategories,
  runwayForecast,
  runwayHistory,
  scheduledOver,
  transferLosses,
  transferPairCreate,
  transferPairUpdate,
  transferSides,
  upcoming,
  wishRunway,
  wishTotals,
} from '@/modules/finance';
import { periodOf } from '@/lib/period';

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

const CATS = [cat('food', 'Food', 'expense'), cat('salary', 'Salary', 'income'), cat('tout', 'Transfer Out', 'expense'), cat('tin', 'Transfer In', 'income')];

const build = (p: Partial<FinanceInput>) =>
  buildFinanceData({ accounts: [], transactions: [], categories: CATS, rates: RATES, baseCurrency: 'UAH', ...p });

describe('account order (TNX-135)', () => {
  const day = (d: number) => new Date(2026, 11, d, 10);
  it('most entries in the last 30 days first, transfer legs count, ties keep their order', () => {
    const list = [acc('a', 'UAH', 0), acc('b', 'UAH', 0), acc('c', 'UAH', 0), acc('d', 'UAH', 0)];
    const entries = [
      { accountId: 'c', date: day(10) },
      { accountId: 'c', date: day(14) },
      { accountId: 'b', date: day(12) },
      // Older than 30 days and future-dated ones do not count.
      { accountId: 'd', date: new Date(2026, 9, 1) },
      { accountId: 'd', date: new Date(2026, 9, 2) },
      { accountId: 'd', date: day(20) },
    ];
    expect(byAccountUse(list, entries, now).map((a) => a.id)).toEqual(['c', 'b', 'a', 'd']);
  });
  it('FinanceData keeps accounts in that order', () => {
    const data = build({
      now,
      accounts: [acc('cash', 'UAH', 0), acc('card', 'UAH', 0), acc('usd', 'USD', 0)],
      transactions: [
        tx('card', 'expense', 10, day(5)),
        tx('card', 'expense', 10, day(6)),
        tx('usd', 'expense', 10, day(7), { categoryId: 'tout', pairId: 'p1' }),
        tx('cash', 'income', 10, day(7), { categoryId: 'tin', pairId: 'p1' }),
        tx('usd', 'expense', 10, day(8)),
      ],
    });
    expect(data.accounts.map((a) => a.id)).toEqual(['card', 'usd', 'cash']);
    expect(activeAccounts(data).map((a) => a.id)).toEqual(['card', 'usd', 'cash']);
  });
});

describe('balancesBase', () => {
  it('Available = not saving, not archived; Total = every active account; future entries and scheduled are left out', () => {
    const accounts = [
      acc('card', 'UAH', 1000),
      acc('save', 'USD', 100, { isSaving: true }),
      acc('old', 'UAH', 5000, { archived: true }),
    ];
    // Stored balance already includes the future expense of 200 (TransactionRepository applies it at once).
    const transactions = [tx('card', 'expense', 200, new Date(2026, 11, 20))];
    const scheduled: ScheduledTransaction[] = [
      { id: 's', userId: 'u', accountId: 'card', type: 'expense', amount: 10_000, currency: 'UAH', description: 'Rent', categoryId: 'food', tags: [], nextDate: new Date(2026, 11, 16), recurrence: 'monthly', isActive: true, createdAt: T0, updatedAt: T0 },
    ];
    const data = build({ accounts, transactions });
    const withScheduled = build({ accounts, transactions, scheduled });
    expect(balancesBase(data, 'UAH', now)).toEqual({ liquid: 1200, total: 1200 + 4000 });
    expect(balancesBase(withScheduled, 'UAH', now)).toEqual(balancesBase(data, 'UAH', now));
  });

  it('takes the transfer fee from the source account', () => {
    const accounts = [acc('a', 'UAH', 900), acc('b', 'UAH', 100)];
    const transactions = [
      tx('a', 'expense', 100, new Date(2026, 11, 1), { categoryId: 'tout', pairId: 'p', fee: 5 }),
      tx('b', 'income', 100, new Date(2026, 11, 1), { categoryId: 'tin', pairId: 'p' }),
    ];
    const data = build({ accounts, transactions });
    expect(accountBalance(data, accounts[0], now)).toBe(895);
    expect(accountBalance(data, accounts[1], now)).toBe(100);
    expect(periodTotals(data, periodOf('month', now), 'UAH', undefined, now)).toEqual({ income: 0, expense: 0, net: 0 });
  });
});

describe('buildFeed', () => {
  it('keeps a stable order when date and time are equal: the one created later first', () => {
    const at = new Date(2026, 11, 10, 9, 30);
    const first = tx('a', 'expense', 1, at, { createdAt: new Date(2026, 11, 10, 9, 31) });
    const second = tx('a', 'expense', 2, at, { createdAt: new Date(2026, 11, 10, 9, 32) });
    const data = build({ accounts: [acc('a', 'UAH', 0)], transactions: [first, second] });
    expect(buildFeed(data).map((i) => i.id)).toEqual([second.id, first.id]);
    expect(buildFeed(build({ accounts: [acc('a', 'UAH', 0)], transactions: [second, first] })).map((i) => i.id)).toEqual([second.id, first.id]);
  });

  it('shows a transfer pair as one item and groups by day with signed totals', () => {
    const accounts = [acc('a', 'UAH', 0), acc('b', 'USD', 0)];
    const d = new Date(2026, 11, 10, 10);
    const data = build({
      accounts,
      transactions: [
        tx('a', 'expense', 400, d, { categoryId: 'tout', pairId: 'p', fee: 10 }),
        tx('b', 'income', 9.5, d, { categoryId: 'tin', pairId: 'p', currency: 'USD' }),
        tx('a', 'income', 1000, new Date(2026, 11, 10, 8), { categoryId: 'salary' }),
      ],
    });
    const feed = buildFeed(data);
    expect(feed.map((i) => i.type)).toEqual(['transfer', 'tx']);
    const [day] = groupByDay(data, feed, 'UAH');
    expect(day.total).toBe(1000 - 10);
    expect(groupByDay(data, feed, 'UAH', 'a')[0].total).toBe(1000 - 410);
    const tr = feed[0].type === 'transfer' ? feed[0].tr : null;
    expect(transferSides(data, tr!, 'UAH')).toMatchObject({ send: { amount: 400, fee: 10, currency: 'UAH' }, receive: { amount: 9.5, currency: 'USD' } });
  });
});

describe('availableBalance (TNX-136)', () => {
  const sch = (id: string, accountId: string, type: ScheduledTransaction['type'], amount: number, nextDate: Date, recurrence = 'monthly'): ScheduledTransaction => ({
    id, userId: 'u', accountId, type, amount, currency: 'UAH', description: id, categoryId: 'food', tags: [], nextDate, recurrence: recurrence as ScheduledTransaction['recurrence'], isActive: true, createdAt: T0, updatedAt: T0,
  });
  const wish = (amount: number, currency: string, extra: Partial<FinanceWish> = {}): FinanceWish => ({ amount, currency: currency as FinanceWish['currency'], status: 'confirmed', ...extra });
  const input = () => ({
    now,
    accounts: [acc('card', 'UAH', 10_000), acc('save', 'UAH', 5_000, { isSaving: true }), acc('old', 'UAH', 999, { archived: true })],
    transactions: [
      tx('card', 'expense', 200, new Date(2026, 11, 20)), // future-dated: planned
      tx('save', 'expense', 300, new Date(2026, 11, 20)), // from savings: not money to spend
    ],
    scheduled: [
      sch('rent', 'card', 'expense', 500, new Date(2026, 11, 25)), // in 10 days
      sch('gym', 'card', 'expense', 100, new Date(2026, 11, 16), 'weekly'), // 16, 23, 30 Dec, 6, 13 Jan → 5
      sch('far', 'card', 'expense', 700, new Date(2027, 1, 1)), // beyond 30 days
      sch('salary', 'card', 'income', 9_000, new Date(2026, 11, 20)), // incomes never add
      sch('fund', 'save', 'expense', 400, new Date(2026, 11, 20)), // from savings
    ],
    wishlistItems: [
      wish(100, 'USD'), // 4 000 ₴
      wish(1_000, 'UAH', { status: undefined, isConfirmed: true }), // old document: confirmed
      wish(50, 'UAH', { status: 'wish' }),
      wish(70, 'UAH', { status: 'bought' }),
    ],
  });

  it('Total − Savings − next 30 days of planned spending − confirmed wishes', () => {
    const b = availableBalance(build(input()), 'UAH', now);
    // The card's stored balance holds the future-dated 200; today it is 10 200.
    expect(b.cash).toBe(10_200);
    expect(b.savings).toBe(5_300);
    expect(b.total).toBe(15_500);
    expect(b.scheduled).toBe(200 + 500 + 5 * 100);
    expect(b.wishes).toBe(5_000);
    expect(b.available).toBe(10_200 - 1_200 - 5_000);
  });

  it('counts only wishes of existing lists when the lists are known', () => {
    const lists = { wishlistItems: [wish(100, 'UAH', { wishlistId: 'a' }), wish(900, 'UAH', { wishlistId: 'gone' }), wish(5, 'UAH')] };
    const known = availableBalance(build({ now, accounts: [acc('card', 'UAH', 10_000)], ...lists, wishlists: [{ id: 'a' }] }), 'UAH', now);
    expect(known.wishes).toBe(100);
    const unknown = availableBalance(build({ now, accounts: [acc('card', 'UAH', 10_000)], ...lists }), 'UAH', now);
    expect(unknown.wishes).toBe(1_005);
  });

  it('is cash and cards when nothing is planned', () => {
    const b = availableBalance(build({ now, accounts: [acc('card', 'UAH', 10_000)] }), 'UAH', now);
    expect(b).toEqual({ total: 10_000, cash: 10_000, savings: 0, scheduled: 0, wishes: 0, available: 10_000 });
  });

  it('Runway spends cash minus confirmed wishes, not the scheduled ones; wishRunway does not count a wish twice', () => {
    const spend = [new Date(2026, 8, 5), new Date(2026, 9, 5), new Date(2026, 10, 5)].map((d) => tx('card', 'expense', 1_000, d));
    const data = build({ ...input(), accounts: [acc('card', 'UAH', 10_000)], transactions: spend, wishlistItems: [wish(100, 'USD')] });
    const r = runwayForecast(data, 'UAH', now);
    expect(r.liquid).toBe(10_000);
    expect(r.wishes).toBe(4_000);
    expect(r.capital).toBe(6_000);
    expect(r.current.months).toBeCloseTo(6);
    // Wishlist summary: «Buying them: Runway A → B» — A without the confirmed ones, B = Home.
    const all = wishRunway(data, 'UAH', 4_000, now, 4_000)!;
    expect(all.before).toBeCloseTo(10);
    expect(all.after).toBeCloseTo(6);
    // A new 1 000 ₴ wish: from Home's number down.
    const extra = wishRunway(data, 'UAH', 1_000, now)!;
    expect(extra.before).toBeCloseTo(6);
    expect(extra.after).toBeCloseTo(5);
  });

  it('Runway over time ends at the Home number: today takes off the confirmed wishes', () => {
    // From July: three full months before November, so the history has points.
    const spend = [6, 7, 8, 9, 10].map((m) => new Date(2026, m, 5)).map((d) => tx('card', 'expense', 1_000, d));
    const data = build({ accounts: [acc('card', 'UAH', 10_000)], transactions: spend, wishlistItems: [wish(100, 'USD')] });
    const h = runwayHistory(data, 'UAH', now);
    expect(h.at(-1)!.value).toBeCloseTo(runwayForecast(data, 'UAH', now).current.months, 1);
    expect(h.at(-1)!.value).toBe(6);
  });
});

describe('runwayForecast', () => {
  it('Available / average spend of the 3 full months before now, income ignored', () => {
    const accounts = [acc('a', 'UAH', 30_000)];
    const transactions = [
      tx('a', 'expense', 9_000, new Date(2026, 8, 10)),
      tx('a', 'expense', 10_000, new Date(2026, 9, 10)),
      tx('a', 'expense', 11_000, new Date(2026, 10, 10)),
      tx('a', 'income', 50_000, new Date(2026, 10, 1), { categoryId: 'salary' }),
      tx('a', 'expense', 99_000, new Date(2026, 11, 1)), // this month: not in the basis
      tx('a', 'expense', 50_000, new Date(2026, 7, 1)), // 4 months ago: not in the basis
    ];
    const r = runwayForecast(build({ accounts, transactions }), 'UAH', now);
    expect(r.current.burn).toBe(10_000);
    expect(r.current.months).toBeCloseTo(3);
    expect(r.liquid).toBe(30_000);
  });

  it('caps budgeted categories at their limit in the budget forecast', () => {
    const accounts = [acc('a', 'UAH', 30_000)];
    const transactions = [new Date(2026, 8, 5), new Date(2026, 9, 5), new Date(2026, 10, 5)].map((d) => tx('a', 'expense', 10_000, d));
    const budgets: Budget[] = [{ id: 'b', userId: 'u', categoryId: 'food', amount: 6_000, period: 'month', startDate: T0, alertThreshold: 80, isActive: true, createdAt: T0, updatedAt: T0 }];
    const r = runwayForecast(build({ accounts, transactions, budgets }), 'UAH', now);
    expect(r.current.burn).toBe(10_000);
    expect(r.budget.burn).toBe(6_000);
    expect(r.budget.months).toBeCloseTo(5);
  });

  it('is endless without spending', () => {
    const r = runwayForecast(build({ accounts: [acc('a', 'UAH', 100)] }), 'UAH', now);
    expect(r.current.months).toBe(Infinity);
    expect(r.current.runsOut).toBeNull();
  });
});

describe('transferLosses', () => {
  const accounts = [acc('usd', 'USD', 0), acc('uah', 'UAH', 0), acc('uah2', 'UAH', 0)];
  const d = new Date(2026, 11, 3);
  const pair = (id: string, from: string, to: string, amountFrom: number, amountTo: number, extra: Partial<Transaction> = {}) => [
    tx(from, 'expense', amountFrom, d, { categoryId: 'tout', pairId: id, ...extra }),
    tx(to, 'income', amountTo, d, { categoryId: 'tin', pairId: id }),
  ];

  it('counts the spread against the saved market rate, plus the fee', () => {
    // Market 40 UAH per USD; got 39 → lost 100 UAH, plus a 1 USD fee (40 UAH).
    const data = build({ accounts, transactions: pair('p', 'usd', 'uah', 100, 3900, { marketRate: 40, fee: 1 }) });
    const r = transferLosses(data, periodOf('month', now), 'UAH');
    expect(r.total).toBe(-140);
    expect(r.items[0]).toMatchObject({ converted: true, hasRate: true });
    expect(r.items[0].spreadPct).toBeCloseTo(-2.5);
  });

  it('a transfer without a saved market rate loses nothing', () => {
    const data = build({ accounts, transactions: pair('p', 'usd', 'uah', 100, 3000, { fee: 1 }) });
    const r = transferLosses(data, periodOf('month', now), 'UAH');
    expect(r.total).toBe(0);
    expect(r.items[0].hasRate).toBe(false);
  });

  it('a same-currency transfer loses only its fee', () => {
    const data = build({ accounts, transactions: pair('p', 'uah', 'uah2', 500, 500, { fee: 7 }) });
    expect(transferLosses(data, periodOf('month', now), 'UAH').total).toBe(-7);
  });
});

describe('occurrences', () => {
  const s = (repeat: 'once' | 'weekly' | 'monthly' | 'yearly' | 'daily', nextDate: Date, endDate?: Date) => ({ repeat, nextDate, endDate });

  it('monthly keeps the day of month: 31 Jan → 28 Feb → 31 Mar', () => {
    const dates = occurrences(s('monthly', new Date(2027, 0, 31)), new Date(2027, 0, 1), new Date(2027, 3, 30));
    expect(dates.map((d) => [d.getMonth(), d.getDate()])).toEqual([[0, 31], [1, 28], [2, 31], [3, 30]]);
  });

  it('honours the end date, «once» and weekly steps', () => {
    expect(occurrences(s('weekly', new Date(2027, 0, 1), new Date(2027, 0, 20)), new Date(2026, 11, 31), new Date(2027, 1, 1))).toHaveLength(3);
    expect(occurrences(s('once', new Date(2027, 0, 1)), new Date(2026, 11, 31), new Date(2028, 0, 1))).toHaveLength(1);
    expect(nextOccurrence(s('once', new Date(2026, 0, 1)), now)).toBeNull();
    expect(nextOccurrence(s('yearly', new Date(2024, 1, 29)), now)).toEqual(new Date(2027, 1, 28));
  });

  it('older daily documents still give a date a day', () => {
    expect(occurrences(s('daily', new Date(2026, 11, 16)), now, new Date(2026, 11, 20))).toHaveLength(5);
  });

  it('upcoming lists scheduled occurrences and future transactions, soonest first, never executed', () => {
    const data = build({
      accounts: [acc('a', 'UAH', 0)],
      transactions: [tx('a', 'expense', 50, new Date(2026, 11, 18))],
      scheduled: [{ id: 's', userId: 'u', accountId: 'a', type: 'expense', amount: 10, currency: 'UAH', description: 'Gym', categoryId: 'food', tags: [], nextDate: new Date(2026, 11, 16), recurrence: 'weekly', isActive: true, createdAt: T0, updatedAt: T0 }],
    });
    expect(upcoming(data, new Date(2026, 11, 31), now).map((i) => [i.source, i.date.getDate()])).toEqual([
      ['scheduled', 16], ['future', 18], ['scheduled', 23], ['scheduled', 30],
    ]);
  });
});

describe('budgetState', () => {
  const accounts = [acc('a', 'UAH', 0)];
  const budget = (amount: number, extra: Partial<Budget> = {}): Budget => ({ id: 'b', userId: 'u', categoryId: 'food', amount, period: 'month', startDate: T0, alertThreshold: 80, isActive: true, createdAt: T0, updatedAt: T0, ...extra });
  const spend = (amount: number) => [tx('a', 'expense', amount, new Date(2026, 11, 2))];
  const state = (amount: number, spent: number, extra: Partial<Budget> = {}) => {
    const data = build({ accounts, transactions: spend(spent), budgets: [budget(amount, extra)] });
    return budgetState(data, data.budgets[0], now);
  };

  it('over / ahead of pace / near / ok', () => {
    // 15 Dec noon: ~46% of December gone.
    expect(state(1000, 1000).status).toBe('over');
    expect(state(1000, 700).status).toBe('ahead');
    expect(state(1000, 300).status).toBe('ok');
    const half = state(1000, 500);
    expect(half.status).toBe('ok');
    expect(half.left).toBe(500);
    expect(half.daysLeft).toBe(17);
    expect(half.perDay).toBeCloseTo(29.41, 2);
  });

  it('counts in the budget currency; older budgets without one use the base currency', () => {
    expect(state(25, 400, { currency: 'USD' }).spent).toBe(10);
    expect(state(1000, 400).budget.currency).toBe('UAH');
  });

  it('reads older day / year budgets as their monthly share and skips inactive ones', () => {
    const data = build({
      accounts,
      budgets: [budget(100, { id: 'd', period: 'day' as Budget['period'] }), budget(1200, { id: 'y', period: 'year' as Budget['period'] }), budget(5, { id: 'off', isActive: false })],
    });
    expect(data.budgets.map((b) => [b.id, b.period, b.limit])).toEqual([['d', 'month', 3043.75], ['y', 'month', 100]]);
  });

  it('keeps inactive scheduled payments only when they are over: shown as ended, never forecast', () => {
    const sch = (id: string, extra: Partial<ScheduledTransaction>): ScheduledTransaction => ({ id, userId: 'u', accountId: 'a', type: 'expense', amount: 10, currency: 'UAH', description: id, categoryId: 'food', tags: [], nextDate: new Date(2020, 0, 1), recurrence: 'monthly', isActive: false, createdAt: T0, updatedAt: T0, ...extra });
    const data = build({
      accounts,
      scheduled: [
        sch('ended', { endDate: new Date(2020, 5, 1) }),
        sch('once-past', { recurrence: 'once' }),
        sch('paused', { nextDate: new Date(2099, 0, 1) }),
        sch('active', { isActive: true, nextDate: new Date(2099, 0, 1) }),
      ],
    });
    expect(data.scheduled.map((s) => s.id)).toEqual(['ended', 'once-past', 'active']);
    expect(nextOccurrence(data.scheduled[0], new Date(2026, 11, 5))).toBeNull();
  });

  it('marks a payment over by its end date or a past one-off date, so an edit into the future switches it back on', () => {
    const at = new Date(2026, 11, 5);
    expect(scheduledOver({ recurrence: 'monthly', nextDate: new Date(2026, 0, 1), endDate: new Date(2026, 5, 1) }, at)).toBe(true);
    expect(scheduledOver({ recurrence: 'monthly', nextDate: new Date(2026, 0, 1), endDate: new Date(2027, 5, 1) }, at)).toBe(false);
    expect(scheduledOver({ recurrence: 'monthly', nextDate: new Date(2026, 0, 1) }, at)).toBe(false);
    expect(scheduledOver({ recurrence: 'once', nextDate: new Date(2026, 11, 1) }, at)).toBe(true);
    expect(scheduledOver({ recurrence: 'once', nextDate: new Date(2026, 11, 12) }, at)).toBe(false);
  });

  it('drops budgets whose category was deleted, so totals and runway never count them', () => {
    const data = build({ accounts, budgets: [budget(1000), budget(500, { id: 'gone', categoryId: 'deleted' })] });
    expect(data.budgets.map((b) => b.id)).toEqual(['b']);
    expect(budgetsSummary(data, 'UAH', now).limit).toBe(1000);
  });

  it('leaves analytics-excluded spending out of budgets and totals', () => {
    const data = build({ accounts, transactions: [tx('a', 'expense', 300, new Date(2026, 11, 2), { excludeFromAnalytics: true })], budgets: [budget(1000)] });
    expect(budgetState(data, data.budgets[0], now).spent).toBe(0);
    expect(buildFeed(data)).toHaveLength(1);
  });
});

describe('transfer pair', () => {
  const usd = acc('usd', 'USD', 0);
  const uah = acc('uah', 'UAH', 0);
  const eur = acc('eur', 'EUR', 0);

  it('creates both legs with the market rate on Transfer Out', () => {
    const { out, in: inLeg } = transferPairCreate(
      { from: usd, to: uah, amountFrom: 100, amountTo: 3900, fee: 1, date: now },
      { pairId: 'p', outCategoryId: 'tout', inCategoryId: 'tin' },
      RATES,
    );
    expect(out).toMatchObject({ accountId: 'usd', type: 'expense', amount: 100, fee: 1, marketRate: 40, exchangeRate: 1, pairId: 'p', categoryId: 'tout', currency: 'USD' });
    expect(inLeg).toMatchObject({ accountId: 'uah', type: 'income', amount: 3900, exchangeRate: 1 / 40, pairId: 'p', categoryId: 'tin' });
    expect(inLeg).not.toHaveProperty('marketRate');
  });

  it('updates amount, account, date and fee on both sides; the market rate changes only with the currency pair', () => {
    const d = new Date(2026, 11, 1);
    const data = build({
      accounts: [usd, uah, eur],
      transactions: [
        tx('usd', 'expense', 100, d, { categoryId: 'tout', pairId: 'p', marketRate: 41, fee: 1, currency: 'USD' }),
        tx('uah', 'income', 4000, d, { categoryId: 'tin', pairId: 'p' }),
      ],
    });
    const tr = data.transfers[0];
    const later = new Date(2026, 11, 2);
    const same = transferPairUpdate(tr, { amountFrom: 110, amountTo: 4400, date: later, fee: null }, data.accounts, RATES);
    expect(same.out).toMatchObject({ amount: 110, date: later, accountId: 'usd', fee: undefined });
    expect(same.out).not.toHaveProperty('marketRate');
    expect(same.in).toMatchObject({ amount: 4400, date: later, accountId: 'uah' });

    const moved = transferPairUpdate(tr, { toAccount: eur, amountTo: 80 }, data.accounts, RATES);
    expect(moved.in).toMatchObject({ accountId: 'eur', currency: 'EUR', amount: 80, description: 'From usd' });
    expect(moved.out).toMatchObject({ marketRate: 0.8, description: 'To eur' });
    expect(() => transferPairUpdate(tr, { toAccount: usd }, data.accounts, RATES)).toThrow();
  });
});

describe('categories and wishlists', () => {
  it('Transfer In / Out never show in pickers', () => {
    expect(pickableCategories(CATS).map((c) => c.id)).toEqual(['food', 'salary']);
  });

  it('wish totals and runway after a purchase', () => {
    const t = wishTotals({ rates: RATES }, [
      { price: 10, currency: 'USD', status: 'confirmed' },
      { price: 400, currency: 'UAH', status: 'wish' },
      { price: 1, currency: 'USD', status: 'bought' },
    ], 'UAH');
    expect(t).toEqual({ confirmed: 400, wish: 400, open: 800, bought: 40, count: 2 });
    const data = build({
      accounts: [acc('a', 'UAH', 30_000)],
      transactions: [new Date(2026, 8, 5), new Date(2026, 9, 5), new Date(2026, 10, 5)].map((d) => tx('a', 'expense', 10_000, d)),
    });
    expect(wishRunway(data, 'UAH', 10_000, now)).toEqual({ before: 3, after: 2, short: false });
  });
});
