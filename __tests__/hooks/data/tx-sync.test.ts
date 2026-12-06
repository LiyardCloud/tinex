import type { Transaction } from '@/core/models';
import { decideSync, SYNC_MARGIN_MS, syncCursor } from '@/hooks/data/tx-sync';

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

describe('transactions change check', () => {
  it('cursor: the later of the newest updatedAt and the last sync, minus the clock margin, never in the future', () => {
    const list = [tx('a', 1), tx('b', 3), tx('c', 2)];
    expect(syncCursor(list, 0, NOW).getTime()).toBe(new Date(2026, 10, 3).getTime() - SYNC_MARGIN_MS);
    // A bulk write long ago is not read again on every check: the last sync moves the cursor past it.
    const syncedAt = new Date(2026, 11, 5).getTime();
    expect(syncCursor(list, syncedAt, NOW).getTime()).toBe(syncedAt - SYNC_MARGIN_MS);
    const ahead = [tx('a', 1, { updatedAt: new Date('2027-01-01T00:00:00Z') })];
    expect(syncCursor(ahead, 0, NOW).getTime()).toBe(NOW.getTime() - SYNC_MARGIN_MS);
  });

  it('nothing changed and the count matches: same', () => {
    const list = [tx('a', 1), tx('b', 2)];
    expect(decideSync(list, [], 2)).toEqual({ kind: 'same' });
  });

  it('our own recent writes read back unchanged are not changes', () => {
    const list = [tx('a', 1), tx('b', 2)];
    expect(decideSync(list, [tx('b', 2)], 2)).toEqual({ kind: 'same' });
  });

  it('an edit and a new transaction from another device are merged, newest date first', () => {
    const list = [tx('b', 2), tx('a', 1)];
    const edited = tx('a', 1, { amount: 50, updatedAt: NOW });
    const added = tx('n', 5, { updatedAt: NOW });
    const d = decideSync(list, [edited, added], 3);
    expect(d.kind).toBe('merge');
    if (d.kind !== 'merge') return;
    expect(d.changed).toBe(2);
    expect(d.list.map((t) => t.id)).toEqual(['n', 'b', 'a']);
    expect(d.list.find((t) => t.id === 'a')?.amount).toBe(50);
    expect(list.find((t) => t.id === 'a')?.amount).toBe(10);
  });

  it('a deletion elsewhere leaves the count short: full read', () => {
    const list = [tx('a', 1), tx('b', 2)];
    expect(decideSync(list, [], 1)).toEqual({ kind: 'full' });
    expect(decideSync(list, [tx('n', 3, { updatedAt: NOW })], 2)).toEqual({ kind: 'full' });
  });
});
