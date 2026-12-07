import { createSeed } from '../../scripts/seed-emulator/mock/seed';
import { RATES_TO_UAH } from '../../scripts/seed-emulator/mock/rates';
import { toProduction } from '../../scripts/seed-emulator/transform';
import { periodOf } from '@/lib/period';
import { accountBalance, activeAccounts, availableBalance, budgetProgress, buildFinanceData, periodTotals, runwayForecast } from '@/modules/finance';
import { fixedRates } from '../src/rates';
import { client, closeDb, makeApp, newUid, seedInput, writeSeed } from './v1-helpers';

/**
 * Criterion 2: the API's balances and totals are Home's numbers. The emulator seed (the data the golden test and
 * the visual stage use) is written for a test user; /v1/summary must answer what the Home widgets compute
 * (modules/dashboard/widgets.tsx: balancesBase, periodTotals of this month, budgetProgress, runwayForecast) on
 * the same documents, and the golden numbers of seed-golden.test.ts.
 */
const now = new Date(2026, 11, 5, 12, 0, 0);
const rates = { USD: 1, UAH: RATES_TO_UAH.USD / RATES_TO_UAH.UAH, EUR: RATES_TO_UAH.USD / RATES_TO_UAH.EUR };
const uid = newUid('golden');
const docs = toProduction(createSeed(now), uid, now, '1.3.0');
const app = makeApp({ rates: fixedRates(rates), now: () => now });
const api = client(app, uid);

beforeAll(() => writeSeed(uid, docs));
afterAll(closeDb);

const home = () => {
  const data = buildFinanceData(seedInput(uid, docs, rates));
  return { data, bal: availableBalance(data, 'UAH', now), month: periodTotals(data, periodOf('month', now), 'UAH', undefined, now) };
};

describe('/v1/summary = Home on the seed', () => {
  it('Available, Total, this month and the golden numbers', async () => {
    const res = await api('GET', '/v1/summary');
    expect(res.status).toBe(200);
    const s = res.body;
    const { bal, month } = home();
    expect(s.currency).toBe('UAH');
    // TNX-136: Available = cash and cards − planned spending of the next 30 days − confirmed wishes.
    expect(s.available).toBe(bal.available);
    expect(s.availableParts).toEqual({ cashAndCards: bal.cash, savings: bal.savings, scheduledNext30Days: bal.scheduled, confirmedWishes: bal.wishes });
    expect(bal.scheduled).toBeGreaterThan(0);
    expect(bal.wishes).toBeGreaterThan(0);
    expect(s.available).toBe(Math.round((bal.cash - bal.scheduled - bal.wishes) * 100) / 100);
    expect(s.total).toBe(Math.round(bal.total * 100) / 100);
    expect(s.period.spent).toBe(Math.round(month.expense * 100) / 100);
    expect(s.period.income).toBe(Math.round(month.income * 100) / 100);
    // seed-golden.test.ts snapshot (the approved prototype's numbers). It sums the seed in its own order, Home sums
    // newest first; float sums of the two orders may differ in the last cent.
    // The prototype's «available» is cash and cards (before TNX-136).
    const golden = { available: 186642.19, total: 540090.13, spent: 22903.71, income: 58100 };
    for (const [k, v] of Object.entries({ available: s.availableParts.cashAndCards, total: s.total, spent: s.period.spent, income: s.period.income })) {
      expect(Math.abs(v - golden[k as keyof typeof golden])).toBeLessThanOrEqual(0.011);
    }
  });

  it('account balances, budgets and Runway', async () => {
    const s = (await api('GET', '/v1/summary')).body;
    const { data } = home();
    expect(s.accounts.map((a: { id: string; balance: number }) => [a.id, a.balance])).toEqual(
      activeAccounts(data).map((a) => [a.id, accountBalance(data, a, now)]),
    );
    expect(s.budgets.map((b: { id: string; status: string; spent: number }) => [b.id, b.status, b.spent])).toEqual(
      budgetProgress(data, now).map((b) => [b.budget.id, b.status, Math.round(b.spent * 100) / 100]),
    );
    const r = runwayForecast(data, 'UAH', now);
    expect(s.runway.months).toBe(Math.round(r.current.months * 100) / 100);
    expect(s.runway.monthlySpend).toBe(Math.round(r.current.burn * 100) / 100);
    expect(s.runway.money).toBe(r.capital);
  });

  it('/v1/accounts shows the same balances as Home', async () => {
    const res = await api('GET', '/v1/accounts');
    const { data } = home();
    const byId = new Map(res.body.data.map((a: { id: string; balance: number }) => [a.id, a.balance]));
    for (const a of activeAccounts(data)) expect(byId.get(a.id)).toBe(accountBalance(data, a, now));
  });

  it('a second call reads only the change check, and picks up a new transaction', async () => {
    const before = (await api('GET', '/v1/summary')).body;
    const acc = before.accounts.find((a: { currency: string; available: boolean }) => a.currency === 'UAH' && a.available);
    const cat = (await api('GET', '/v1/categories')).body.data.find((c: { type: string; system: boolean }) => c.type === 'expense' && !c.system);
    const tx = await api('POST', '/v1/transactions', { accountId: acc.id, type: 'expense', amount: 100, categoryId: cat.id, date: new Date(2026, 11, 4).toISOString() });
    expect(tx.status).toBe(201);
    const after = (await api('GET', '/v1/summary')).body;
    expect(Math.abs(after.available - (before.available - 100))).toBeLessThanOrEqual(0.011);
    expect(Math.abs(after.period.spent - (before.period.spent + 100))).toBeLessThanOrEqual(0.011);
  });
});
