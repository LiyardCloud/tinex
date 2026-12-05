import { buildFinanceData } from '@/modules/finance';
import { buildCtx, collectAlerts } from '@/modules/dashboard/widgets';
import { DEMO_BASE, demoFinanceInput } from '@/modules/welcome/demo-data';

// The add dialog pulls Firebase in; the widgets' helpers never use it.
jest.mock('@/modules/transactions/add-dialog', () => ({ useAddDialog: () => ({ open: () => undefined }) }));

const ctxAt = (now: Date) => buildCtx(buildFinanceData(demoFinanceInput(now)), DEMO_BASE, now);

// First minutes of a month, mid-month, the last day, and a month start that is also a Monday.
const DAYS = [new Date(2026, 11, 1, 0, 5), new Date(2026, 11, 15, 12, 0), new Date(2026, 11, 31, 23, 50), new Date(2026, 5, 1, 9, 30)];

describe('landing demo data', () => {
  it('accounts in USD with one EUR account, every amount finite', () => {
    const input = demoFinanceInput(DAYS[1]);
    expect(new Set(input.accounts.map((a) => a.currency))).toEqual(new Set(['USD', 'EUR']));
    expect(input.accounts.filter((a) => a.currency === 'EUR')).toHaveLength(1);
    const amounts = [
      ...input.accounts.map((a) => a.balance),
      ...input.transactions.map((t) => t.amount),
      ...(input.budgets ?? []).map((b) => b.amount),
      ...(input.scheduled ?? []).map((s) => s.amount),
    ];
    expect(amounts.every((n) => Number.isFinite(n) && n > 0)).toBe(true);
    expect(input.rates.USD).toBe(1);
  });

  it.each(DAYS)('on %s: 3 budgets, alerts in Needs attention, finite balances', (now) => {
    const ctx = ctxAt(now);
    expect(ctx.budgets).toHaveLength(3);
    expect(ctx.budgets.map((b) => b.category.name).sort()).toEqual(['Cafes', 'Groceries', 'Transport']);
    const alerts = collectAlerts(ctx, now).map((a) => a.id);
    expect(alerts).toEqual(expect.arrayContaining(['over-bud-transport', 'near-bud-cafe', 'soon']));
    expect(alerts).not.toContain('short');
    for (const n of [ctx.bal.total, ctx.bal.liquid, ctx.month.income, ctx.month.expense]) expect(Number.isFinite(n)).toBe(true);
    expect(ctx.bal.liquid).toBeGreaterThan(0);
    expect(ctx.bal.total).toBeGreaterThan(ctx.bal.liquid);
  });

  it('nothing this month is dated in the future or before the 1st', () => {
    const now = DAYS[0];
    const start = new Date(2026, 11, 1).getTime();
    const thisMonth = demoFinanceInput(now).transactions.filter((t) => t.id.startsWith('demo-tx-') && !t.id.startsWith('demo-tx-prev'));
    expect(thisMonth.every((t) => t.date.getTime() >= start && t.date.getTime() <= now.getTime())).toBe(true);
  });
});
