import type { Account, Category, ScheduledTransaction, Transaction } from '@/core/models';
import { accountBalance, accountConversion, balancesBase, buildFinanceData } from '@/modules/finance';

const T0 = new Date(2026, 0, 1);
const RATES = { USD: 1, UAH: 40, EUR: 0.8 };
const acc = (id: string, currency: Account['currency'], balance: number, extra: Partial<Account> = {}): Account => ({
  id, userId: 'u', name: id, type: 'bank', currency, balance, isDefault: false, createdAt: T0, updatedAt: T0, ...extra,
});
const cat = (id: string, name: string, type: Category['type']): Category => ({
  id, userId: 'u', name, type, icon: 'Tag', color: '#111', isDefault: false, createdAt: T0, updatedAt: T0,
});
const tx = (id: string, accountId: string, type: Transaction['type'], amount: number, currency: Transaction['currency'], extra: Partial<Transaction> = {}): Transaction => ({
  id, userId: 'u', accountId, amount, currency, type, categoryId: 'food', description: id, date: new Date(2026, 5, 1), tags: [], createdAt: T0, updatedAt: T0, ...extra,
});
const CATS = [cat('food', 'Food', 'expense'), cat('tout', 'Transfer Out', 'expense'), cat('tin', 'Transfer In', 'income')];

describe('account currency conversion (ST1)', () => {
  const accounts = [acc('mono', 'UAH', 4000), acc('wise', 'USD', 100), acc('savings', 'EUR', 800, { isSaving: true })];
  const transactions = [
    tx('t1', 'mono', 'expense', 400, 'UAH', { exchangeRate: 0.025 }),
    tx('t2', 'mono', 'income', 8000, 'UAH'),
    // mono → wise: 4000 UAH = 100 USD at 40, fee 40 UAH
    tx('out1', 'mono', 'expense', 4000, 'UAH', { pairId: 'p1', categoryId: 'tout', marketRate: 0.025, fee: 40, exchangeRate: 0.025 }),
    tx('in1', 'wise', 'income', 100, 'USD', { pairId: 'p1', categoryId: 'tin', exchangeRate: 1 }),
    // wise → mono: 10 USD = 400 UAH at 40
    tx('out2', 'wise', 'expense', 10, 'USD', { pairId: 'p2', categoryId: 'tout', marketRate: 40 }),
    tx('in2', 'mono', 'income', 400, 'UAH', { pairId: 'p2', categoryId: 'tin' }),
  ];
  const scheduled = [{ id: 's1', userId: 'u', accountId: 'mono', amount: 200, currency: 'UAH', type: 'expense', categoryId: 'food', description: 'Rent', nextDate: new Date(2026, 11, 20), recurrence: 'monthly', isActive: true, createdAt: T0, updatedAt: T0 } as unknown as ScheduledTransaction];
  const data = buildFinanceData({ accounts, transactions, categories: CATS, scheduled, rates: RATES, baseCurrency: 'UAH' });
  const plan = accountConversion(data, accounts[0], 'USD');
  const byId = new Map(plan.transactions.map((t) => [t.id, t]));

  it('converts the account, its transactions and its scheduled payments at today\'s rate', () => {
    expect(plan).toMatchObject({ accountId: 'mono', currency: 'USD', balance: 100 });
    expect(byId.get('t1')).toEqual({ id: 't1', amount: 10, currency: 'USD', exchangeRate: 1 });
    expect(byId.get('t2')).toEqual({ id: 't2', amount: 200, currency: 'USD' });
    expect(plan.scheduled).toEqual([{ id: 's1', amount: 5, currency: 'USD' }]);
  });

  it('transfer legs on the account change currency; fees and market rates are restated, partner amounts stay', () => {
    expect(byId.get('out1')).toEqual({ id: 'out1', amount: 100, currency: 'USD', fee: 1, exchangeRate: 1, marketRate: 1 });
    expect(byId.get('in2')).toEqual({ id: 'in2', amount: 10, currency: 'USD' });
    // The partner's Transfer Out (wise → mono) now reads «USD of mono per 1 USD»: 40 UAH → 1 USD.
    expect(byId.get('out2')).toEqual({ id: 'out2', marketRate: 1 });
    expect(byId.has('in1')).toBe(false);
  });

  it('the converted account is worth the same money in base currency', () => {
    const after = buildFinanceData({
      accounts: accounts.map((a) => (a.id === 'mono' ? { ...a, currency: 'USD' as const, balance: plan.balance } : a)),
      transactions: transactions.map((t) => ({ ...t, ...(byId.get(t.id) ?? {}) }) as Transaction),
      categories: CATS,
      rates: RATES,
      baseCurrency: 'UAH',
    });
    const before = balancesBase(data, 'UAH');
    expect(balancesBase(after, 'UAH')).toEqual(before);
    expect(accountBalance(after, after.accountById.get('mono')!)).toBeCloseTo(accountBalance(data, accounts[0]) / 40, 2);
  });

  it('an account without history converts its balance and scheduled payments too', () => {
    const empty = acc('fresh', 'UAH', 4000);
    const sched = [{ ...scheduled[0], id: 's2', accountId: 'fresh', amount: 400 } as ScheduledTransaction];
    const d = buildFinanceData({ accounts: [empty], transactions: [], categories: CATS, scheduled: sched, rates: RATES, baseCurrency: 'UAH' });
    expect(accountConversion(d, empty, 'USD')).toEqual({ accountId: 'fresh', currency: 'USD', balance: 100, rate: 1 / 40, transactions: [], scheduled: [{ id: 's2', amount: 10, currency: 'USD' }] });
  });
});
