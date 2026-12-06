import { balanceDeltas, balanceEffect } from '@/core/repositories/balance-deltas';

describe('balance deltas for batched transaction writes', () => {
  it('income adds, expense takes, other types do nothing', () => {
    expect(balanceEffect('income', 5)).toBe(5);
    expect(balanceEffect('expense', 5)).toBe(-5);
    expect(balanceEffect('transfer', 5)).toBe(0);
  });

  it('create applies, delete reverts', () => {
    expect([...balanceDeltas([], [{ accountId: 'a', type: 'expense', amount: 10 }])]).toEqual([['a', -10]]);
    expect([...balanceDeltas([{ accountId: 'a', type: 'expense', amount: 10 }], [])]).toEqual([['a', 10]]);
  });

  it('an edit nets the old and the new effect on one account', () => {
    expect([...balanceDeltas([{ accountId: 'a', type: 'expense', amount: 10 }], [{ accountId: 'a', type: 'expense', amount: 12.5 }])]).toEqual([['a', -2.5]]);
  });

  it('moving to another account changes both; an edit with the same amount writes nothing', () => {
    const moved = balanceDeltas([{ accountId: 'a', type: 'expense', amount: 10 }], [{ accountId: 'b', type: 'expense', amount: 10 }]);
    expect(Object.fromEntries(moved)).toEqual({ a: 10, b: -10 });
    expect(balanceDeltas([{ accountId: 'a', type: 'income', amount: 3 }], [{ accountId: 'a', type: 'income', amount: 3 }]).size).toBe(0);
  });

  it('a transfer pair touches both accounts; sums are rounded to cents', () => {
    const pair = balanceDeltas([], [
      { accountId: 'uah', type: 'expense', amount: 0.1 },
      { accountId: 'uah', type: 'expense', amount: 0.2 },
      { accountId: 'usd', type: 'income', amount: 7.333 },
    ]);
    expect(Object.fromEntries(pair)).toEqual({ uah: -0.3, usd: 7.33 });
  });
});
