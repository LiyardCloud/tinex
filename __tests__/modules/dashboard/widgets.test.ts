import type { Account, Budget, Category, ScheduledTransaction, Transaction } from '@/core/models';
import { buildFinanceData, type FinanceInput } from '@/modules/finance';
import { buildCtx, collectAlerts, dashStage } from '@/modules/dashboard/widgets';

// The add dialog pulls Firebase in; the helpers under test never use it.
jest.mock('@/modules/transactions/add-dialog', () => ({ useAddDialog: () => ({ open: () => undefined }) }));

const now = new Date(2026, 11, 15, 12, 0, 0);
const T0 = new Date(2026, 0, 1);
const RATES = { USD: 1, UAH: 40, EUR: 0.8 };

const acc = (id: string, balance: number, extra: Partial<Account> = {}): Account => ({
  id, userId: 'u', name: id, type: 'bank', currency: 'UAH', balance, isDefault: false, createdAt: T0, updatedAt: T0, ...extra,
});
const cat = (id: string, name: string, type: Category['type']): Category => ({
  id, userId: 'u', name, type, icon: 'Tag', color: '#000', isDefault: false, createdAt: T0, updatedAt: T0,
});
let n = 0;
const tx = (accountId: string, type: Transaction['type'], amount: number, date: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, userId: 'u', accountId, amount, currency: 'UAH', type, categoryId: 'food', description: `tx ${n}`, date, tags: [],
  createdAt: date, updatedAt: date, ...extra,
});
const budget = (id: string, categoryId: string, amount: number): Budget => ({
  id, userId: 'u', categoryId, amount, period: 'month', startDate: T0, alertThreshold: 80, isActive: true, createdAt: T0, updatedAt: T0,
});
const sched = (amount: number, nextDate: Date): ScheduledTransaction => ({
  id: `s${++n}`, userId: 'u', accountId: 'card', type: 'expense', amount, currency: 'UAH', description: 'Rent', categoryId: 'food', tags: [],
  nextDate, recurrence: 'monthly', isActive: true, createdAt: T0, updatedAt: T0,
});

const CATS = [cat('food', 'Food', 'expense'), cat('taxi', 'Transport', 'expense'), cat('salary', 'Salary', 'income')];
const build = (p: Partial<FinanceInput>) =>
  buildFinanceData({ accounts: [], transactions: [], categories: CATS, rates: RATES, baseCurrency: 'UAH', ...p });
const ids = (input: Partial<FinanceInput>) => {
  const data = build(input);
  return collectAlerts(buildCtx(data, 'UAH', now), now).map((a) => a.id);
};

describe('dashStage', () => {
  it('no active account → noAccounts; accounts without entries → noTransactions; otherwise full', () => {
    expect(dashStage(build({ accounts: [acc('old', 10, { archived: true })] }))).toBe('noAccounts');
    expect(dashStage(build({ accounts: [acc('card', 10)] }))).toBe('noTransactions');
    expect(dashStage(build({ accounts: [acc('card', 10)], transactions: [tx('card', 'expense', 5, new Date(2026, 11, 2))] }))).toBe('full');
  });
});

describe('buildCtx', () => {
  it('keeps budgets with a category, closest to the limit first; runway is infinite without spend', () => {
    const data = build({
      accounts: [acc('card', 10_000)],
      transactions: [tx('card', 'expense', 90, new Date(2026, 11, 2)), tx('card', 'expense', 50, new Date(2026, 11, 3), { categoryId: 'taxi' })],
      budgets: [budget('b-food', 'food', 1000), budget('b-taxi', 'taxi', 100), budget('b-gone', 'deleted', 10)],
    });
    const ctx = buildCtx(data, 'UAH', now);
    expect(ctx.budgets.map((b) => b.budget.id)).toEqual(['b-taxi', 'b-food']);
    expect(ctx.bal.liquid).toBe(10_000);
    expect(Number.isFinite(buildCtx(build({ accounts: [acc('card', 10)] }), 'UAH', now).runwayMonths)).toBe(false);
  });
});

describe('collectAlerts', () => {
  it('budget over / near the limit', () => {
    const accounts = [acc('card', 10_000)];
    const transactions = [tx('card', 'expense', 150, new Date(2026, 11, 2), { categoryId: 'taxi' }), tx('card', 'expense', 85, new Date(2026, 11, 2))];
    expect(ids({ accounts, transactions, budgets: [budget('b-taxi', 'taxi', 100), budget('b-food', 'food', 100)] })).toEqual(['over-b-taxi', 'near-b-food']);
  });

  it('a liquid account below zero; savings below zero are not flagged', () => {
    expect(ids({ accounts: [acc('card', -5), acc('cash', 100), acc('save', -5, { isSaving: true })] })).toEqual(['neg-card']);
  });

  it('payments in the next 7 days, and a month the scheduled payments do not fit in', () => {
    const accounts = [acc('card', 1000)];
    expect(ids({ accounts, scheduled: [sched(100, new Date(2026, 11, 18))] })).toEqual(['soon']);
    expect(ids({ accounts, scheduled: [sched(5000, new Date(2026, 11, 28))] })).toEqual(['short']);
  });

  it('nothing to flag → no alerts', () => {
    expect(ids({ accounts: [acc('card', 1000)] })).toEqual([]);
  });

  it('bank notifications waiting for an account come first (TNX-132)', () => {
    const data = build({ accounts: [acc('card', 1000)] });
    const alerts = collectAlerts(buildCtx(data, 'UAH', now), now, 2);
    expect(alerts.map((a) => [a.id, a.title, a.href])).toEqual([['bank-pending', '2 bank notifications need an account', '/settings#bank-notifications']]);
    expect(collectAlerts(buildCtx(data, 'UAH', now), now, 1)[0].title).toBe('1 bank notification needs an account');
  });
});
