import type { Transaction } from '@/core/models';
import { applyTxChange, txFromCreate, txFromUpdate, updatesChange } from '@/hooks/data/tx-cache';

const NOW = new Date('2026-12-06T12:00:00Z');
const tx = (id: string, day: number, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  userId: 'u',
  accountId: 'acc',
  amount: 10,
  currency: 'UAH',
  type: 'expense',
  categoryId: 'cat',
  description: id,
  date: new Date(2026, 10, day),
  tags: [],
  createdAt: new Date(2026, 10, day),
  updatedAt: new Date(2026, 10, day),
  ...extra,
});

describe('transactions cache patch', () => {
  it('a created transaction looks like the repository document: optional fields only when set', () => {
    const t = txFromCreate('n1', 'u', { accountId: 'acc', amount: 5, type: 'income', categoryId: 'c', description: 'x', date: new Date(2026, 10, 3), merchantName: '', fee: 0 }, 'USD', NOW);
    expect(t).toEqual({
      id: 'n1', userId: 'u', accountId: 'acc', amount: 5, currency: 'USD', type: 'income', categoryId: 'c', description: 'x',
      date: new Date(2026, 10, 3), tags: [], fee: 0, createdAt: NOW, updatedAt: NOW,
    });
  });

  it('Undo of a notification transaction keeps its mark in the cache (TNX-132)', () => {
    const t = txFromCreate('n2', 'u', { accountId: 'acc', amount: 5, type: 'expense', categoryId: 'c', description: 'x', date: NOW, notificationId: 'bn1', sourceName: 'Privat24' }, 'UAH', NOW);
    expect([t.notificationId, t.sourceName]).toEqual(['bn1', 'Privat24']);
  });

  it('an edit overwrites given fields, keeps the rest, and drops fee / pairId given as undefined', () => {
    const old = tx('a', 1, { fee: 2, pairId: 'p', notes: 'keep' });
    const next = txFromUpdate(old, { id: 'a', amount: 99, fee: undefined, pairId: undefined, description: undefined }, NOW);
    expect(next.amount).toBe(99);
    expect(next.description).toBe('a');
    expect(next.notes).toBe('keep');
    expect('fee' in next).toBe(false);
    expect('pairId' in next).toBe(false);
    expect(next.updatedAt).toBe(NOW);
    expect(old.fee).toBe(2);
  });

  it('the list stays newest first; a put replaces by id; removes drop ids', () => {
    const list = [tx('c', 3), tx('b', 2), tx('a', 1)];
    const out = applyTxChange(list, { put: [tx('d', 4), tx('a', 5, { amount: 1 })], remove: ['b'] });
    expect(out.map((t) => t.id)).toEqual(['a', 'd', 'c']);
    expect(out[0].amount).toBe(1);
    expect(list.map((t) => t.id)).toEqual(['c', 'b', 'a']);
  });

  it('an edit of a transaction missing from the cache asks for a fresh read (null)', () => {
    const list = [tx('a', 1)];
    expect(updatesChange(list, [{ id: 'zzz', amount: 1 }], NOW)).toBeNull();
    expect(updatesChange(list, [{ id: 'a', amount: 7 }], NOW)?.put?.[0].amount).toBe(7);
  });
});
