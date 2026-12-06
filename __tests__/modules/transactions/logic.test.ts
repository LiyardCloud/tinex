import type { Account, Category, Transaction } from '@/core/models';
import { buildFeed, buildFinanceData, feedTotals, type FinanceInput } from '@/modules/finance';
import {
  dayGroupsOf,
  EMPTY_FILTER,
  feedFilterOf,
  filterSearch,
  isFiltered,
  parseFilter,
  rowOf,
  transferMarketDelta,
} from '@/modules/transactions/feed-logic';
import { autoReceived, findEditTarget, recreateInput, startAccountId, pickerAccounts, splitDate, transferCategoryIds } from '@/modules/transactions/form-logic';

const now = new Date(2026, 11, 15, 12, 0, 0);
const T0 = new Date(2026, 0, 1);
const RATES = { USD: 1, UAH: 40, EUR: 0.8 };

const acc = (id: string, currency: Account['currency'], balance: number, extra: Partial<Account> = {}): Account => ({
  id, userId: 'u', name: id, type: 'bank', currency, balance, isDefault: false, createdAt: T0, updatedAt: T0, ...extra,
});
const cat = (id: string, name: string, type: Category['type']): Category => ({
  id, userId: 'u', name, type, icon: 'Tag', color: '#111', isDefault: false, createdAt: T0, updatedAt: T0,
});
let n = 0;
const tx = (accountId: string, type: Transaction['type'], amount: number, date: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, userId: 'u', accountId, amount, currency: 'UAH', type, categoryId: 'food', description: `tx ${n}`, date, tags: [],
  createdAt: date, updatedAt: date, ...extra,
});
const CATS = [cat('food', 'Food', 'expense'), cat('salary', 'Salary', 'income'), cat('tout', 'Transfer Out', 'expense'), cat('tin', 'Transfer In', 'income')];
const build = (p: Partial<FinanceInput>) => buildFinanceData({ accounts: [], transactions: [], categories: CATS, rates: RATES, baseCurrency: 'UAH', ...p });

describe('filter in the URL', () => {
  it('round-trips through the query string; defaults stay out of it', () => {
    const f = { kind: 'expense' as const, period: 'month' as const, accountId: 'mono', categoryId: 'food', query: 'silpo' };
    expect(filterSearch(f)).toBe('kind=expense&cat=food&acc=mono&period=month&q=silpo');
    expect(parseFilter(`?${filterSearch(f)}`)).toEqual(f);
    expect(filterSearch(EMPTY_FILTER)).toBe('');
    expect(isFiltered(EMPTY_FILTER)).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTER, query: '  ' })).toBe(false);
  });

  it('unknown values fall back; a transfer list has no category', () => {
    expect(parseFilter('?kind=bogus&period=decade')).toEqual(EMPTY_FILTER);
    expect(parseFilter('?kind=transfer&cat=food').categoryId).toBeUndefined();
  });
});

describe('list totals and day cards', () => {
  const accounts = [acc('uah', 'UAH', 0), acc('usd', 'USD', 0)];
  const transactions = [
    tx('uah', 'expense', 100, new Date(2026, 11, 14, 10)),
    tx('usd', 'expense', 10, new Date(2026, 11, 14, 9)),
    tx('uah', 'income', 1000, new Date(2026, 11, 13, 9), { categoryId: 'salary' }),
    tx('uah', 'expense', 50, new Date(2026, 11, 12, 9), { pairId: 'p', categoryId: 'tout', fee: 2, marketRate: 0.025 }),
    tx('usd', 'income', 1, new Date(2026, 11, 12, 9), { pairId: 'p', categoryId: 'tin', currency: 'USD' }),
  ];
  const data = build({ accounts, transactions });

  it('Spent = the sum of the shown expenses in base currency; transfers only count as items', () => {
    const feed = buildFeed(data, feedFilterOf({ ...EMPTY_FILTER }, now));
    const t = feedTotals(data, feed, 'UAH');
    expect(t.expense).toBe(100 + 10 * 40);
    expect(t.income).toBe(1000);
    expect(t.count).toBe(4);
    expect(t.byCategory.map((r) => [r.category.id, r.amount, r.count])).toEqual([['food', 500, 2]]);
  });

  it('a day total equals the sum of its rows (base currency); a transfer adds only its fee', () => {
    const feed = buildFeed(data);
    const groups = dayGroupsOf(data, feed, 'UAH');
    expect(groups.map((g) => g.total)).toEqual([-500, 1000, -2]);
    expect(groups[0].items.map((r) => [r.amount, r.currency])).toEqual([[-100, 'UAH'], [-10, 'USD']]);
  });

  it('transfer row: from → to, sent and received, rate vs market', () => {
    const tr = data.transfers[0];
    const row = rowOf(data, { type: 'transfer', id: tr.id, date: tr.date, createdAt: tr.createdAt, tr }, 'UAH');
    expect(row).toMatchObject({ title: 'uah → usd', isTransfer: true, amount: 50, currency: 'UAH', received: { amount: 1, currency: 'USD' } });
    // Market: 50 UAH = 1.25 USD, got 1 → 20 % below.
    expect(transferMarketDelta(data, tr, 'UAH')).toBeCloseTo(-20);
    // An older transfer saved without a market rate: no «below market» (its loss is unknown).
    expect(transferMarketDelta(data, { ...tr, marketRate: undefined }, 'UAH')).toBeNull();
    const inAccount = rowOf(data, { type: 'transfer', id: tr.id, date: tr.date, createdAt: tr.createdAt, tr }, 'UAH', 'uah');
    expect([inAccount.amount, inAccount.currency, inAccount.received]).toEqual([-52, 'UAH', undefined]);
  });

  it('a transaction without a description shows its category', () => {
    const d = build({ accounts, transactions: [tx('uah', 'expense', 1, now, { description: ' ' })] });
    const it0 = buildFeed(d)[0];
    expect(rowOf(d, it0, 'UAH').title).toBe('Food');
  });

  it('a transaction added from a bank notification is marked; others are not (TNX-132)', () => {
    const d = build({ accounts, transactions: [tx('uah', 'expense', 5, now, { notificationId: 'n1', sourceName: 'Privat24' }), tx('uah', 'expense', 1, now)] });
    expect(buildFeed(d).map((it) => rowOf(d, it, 'UAH').fromNotification)).toEqual(expect.arrayContaining([true, undefined]));
  });
});

describe('form helpers', () => {
  const accounts = [acc('a', 'UAH', 100), acc('b', 'USD', 5, { isDefault: true }), acc('old', 'UAH', 0, { archived: true, isDefault: false })];
  const pair = [
    tx('a', 'expense', 40, new Date(2026, 11, 10), { pairId: 'p', categoryId: 'tout', marketRate: 0.025, fee: 1 }),
    tx('b', 'income', 1, new Date(2026, 11, 10), { pairId: 'p', categoryId: 'tin', currency: 'USD' }),
  ];
  const plain = tx('a', 'expense', 7, new Date(2026, 11, 11, 8, 5));
  const data = build({ accounts, transactions: [...pair, plain] });

  it('pickers list active accounts with today’s balance; the default account comes first', () => {
    const list = pickerAccounts(data, now);
    expect(list.map((a) => a.id)).toEqual(['a', 'b']);
    expect(startAccountId(data, list)).toBe('b');
    expect(startAccountId(data, list, 'a')).toBe('a');
    expect(startAccountId(data, list, 'old')).toBe('b');
  });

  it('an edited entry on an archived account keeps that account in the picker', () => {
    expect(pickerAccounts(data, now, ['old', undefined, 'a']).map((a) => a.id)).toEqual(['a', 'b', 'old']);
  });


  it('«They receive» defaults to the sent sum or the market conversion', () => {
    expect(autoReceived(RATES, 100, 'UAH', 'UAH')).toBe(100);
    expect(autoReceived(RATES, 100, 'UAH', 'USD')).toBe(2.5);
    expect(autoReceived(RATES, 0, 'UAH', 'USD')).toBe(0);
  });

  it('an id opens the transaction, or the whole transfer from either leg', () => {
    expect(findEditTarget(data, plain.id)).toMatchObject({ type: 'tx' });
    const byIn = findEditTarget(data, pair[1].id);
    expect(byIn?.type).toBe('transfer');
    expect(byIn?.type === 'transfer' && [byIn.tr.out?.id, byIn.tr.in?.id]).toEqual([pair[0].id, pair[1].id]);
    expect(findEditTarget(data, 'p')?.type).toBe('transfer');
    expect(findEditTarget(data, 'nope')).toBeNull();
  });

  it('Undo recreates the same fields and date, transfer leg links included', () => {
    expect(recreateInput(pair[0])).toEqual({
      currency: 'UAH',
      input: { accountId: 'a', amount: 40, type: 'expense', categoryId: 'tout', description: pair[0].description, date: pair[0].date, tags: [], pairId: 'p', marketRate: 0.025, fee: 1 },
    });
  });

  it('Undo keeps the bank notification mark (TNX-132)', () => {
    expect(recreateInput({ ...plain, notificationId: 'n1', sourceName: 'Privat24' }).input).toMatchObject({ notificationId: 'n1', sourceName: 'Privat24' });
  });

  it('date inputs and transfer categories', () => {
    expect(splitDate(new Date(2026, 0, 5, 7, 3))).toEqual({ date: '2026-01-05', time: '07:03' });
    expect(transferCategoryIds(CATS)).toEqual({ outCategoryId: 'tout', inCategoryId: 'tin' });
    expect(transferCategoryIds(CATS.slice(0, 2))).toBeNull();
  });
});
