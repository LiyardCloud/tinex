import { createSeed } from '../../scripts/seed-emulator/mock/seed';
import { toProduction, TRANSFER_IN_ID, TRANSFER_OUT_ID } from '../../scripts/seed-emulator/transform';

const now = new Date('2026-12-05T12:00:00Z');
const mock = createSeed(now);
const docs = toProduction(mock, 'uid-1', now, '1.3.0');

describe('seed transform (prototype → production models)', () => {
  it('keeps the prototype counts', () => {
    const paired = docs.transactions.filter((t) => t.pairId);
    expect(docs.accounts).toHaveLength(mock.accounts.length);
    expect(docs.transactions.length - paired.length).toBe(mock.transactions.length);
    expect(paired).toHaveLength(mock.transfers.length * 2);
    expect(docs.budgets).toHaveLength(mock.budgets.length);
    expect(docs.scheduledTransactions).toHaveLength(mock.scheduled.length);
    expect(docs.wishlists).toHaveLength(mock.wishlists.length);
    expect(docs.wishlistItems).toHaveLength(mock.wishlists.reduce((n, w) => n + w.items.length, 0));
  });

  it('writes every transfer as a Transfer Out / Transfer In pair', () => {
    for (const tr of mock.transfers) {
      const legs = docs.transactions.filter((t) => t.pairId === tr.id);
      expect(legs.map((t) => [t.type, t.categoryId, t.accountId, t.amount])).toEqual([
        ['expense', TRANSFER_OUT_ID, tr.fromAccountId, tr.amountFrom],
        ['income', TRANSFER_IN_ID, tr.toAccountId, tr.amountTo],
      ]);
    }
  });

  it('stores balances the way TransactionRepository does (every amount, future ones too)', () => {
    for (const a of mock.accounts) {
      const delta = docs.transactions
        .filter((t) => t.accountId === a.id)
        .reduce((s, t) => s + (t.type === 'income' ? 1 : -1) * (t.amount as number), 0);
      const acc = docs.accounts.find((x) => x.id === a.id)!;
      expect(acc.balance).toBeCloseTo(a.initialBalance + delta, 2);
    }
  });

  it('shows the prototype current balance once future entries are subtracted for display', () => {
    // getAccountBalanceBreakdown: current = stored − futureImpact. Prototype: initial + past entries (no fees).
    const mono = docs.accounts.find((a) => a.id === 'acc-mono')!;
    const future = docs.transactions.filter((t) => t.accountId === 'acc-mono' && (t.date as Date) > now);
    expect(future.length).toBeGreaterThan(0);
    const futureImpact = future.reduce((s, t) => s + (t.type === 'income' ? 1 : -1) * (t.amount as number), 0);
    const pastDelta = docs.transactions
      .filter((t) => t.accountId === 'acc-mono' && (t.date as Date) <= now)
      .reduce((s, t) => s + (t.type === 'income' ? 1 : -1) * (t.amount as number), 0);
    expect((mono.balance as number) - futureImpact).toBeCloseTo(18500 + pastDelta, 2);
  });

  it('gives every document the owner, no undefined values, and production enums', () => {
    const all = Object.values(docs).flat();
    for (const d of all) {
      expect(d.userId).toBe('uid-1');
      expect(Object.values(d)).not.toContain(undefined);
    }
    const accountTypes = ['bank', 'cash', 'credit_card', 'investment', 'savings', 'other'];
    for (const a of docs.accounts) expect(accountTypes).toContain(a.type);
    for (const s of docs.scheduledTransactions) expect(['once', 'daily', 'weekly', 'monthly', 'yearly']).toContain(s.recurrence);
    expect(docs.userSettings[0]).toMatchObject({ id: 'uid-1', baseCurrency: 'UAH', seenVersion: '1.3.0' });
  });

  it('writes wishlists with icon and colour, items with status and the old app\'s fields', () => {
    for (const w of docs.wishlists) expect(w).toMatchObject({ icon: expect.any(String), color: expect.any(String) });
    const items = mock.wishlists.flatMap((w) => w.items);
    for (const i of items) {
      const d = docs.wishlistItems.find((x) => x.id === i.id)!;
      expect(d).toMatchObject({ status: i.status, isConfirmed: i.status !== 'wish', categoryId: expect.any(String) });
      expect(d.url).toBe(i.url);
      if (i.status === 'bought') expect(d.boughtAt).toBeInstanceOf(Date);
      else expect(d.boughtAt).toBeNull();
    }
  });

  it('marks scheduled payments that already ended as inactive', () => {
    const ended = docs.scheduledTransactions.filter((s) => s.endDate && (s.endDate as Date) < now);
    expect(ended.length).toBeGreaterThan(0);
    for (const s of ended) expect(s.isActive).toBe(false);
  });
});
