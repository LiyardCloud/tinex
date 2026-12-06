import type { TransactionType } from '@/core/models';

/** What a transaction does to its account's balance: income adds, expense takes, anything else leaves it. */
export interface BalanceEffect {
  accountId: string;
  type: TransactionType | string;
  amount: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Signed balance change of one transaction (income +amount, expense −amount, other types 0). */
export const balanceEffect = (type: TransactionType | string, amount: number): number =>
  type === 'income' ? amount : type === 'expense' ? -amount : 0;

/**
 * Balance changes per account for a set of writes, ready for `increment()`: `before` are the transactions as they
 * were (reverted), `after` as they will be (applied). Create = only after, delete = only before, edit = both.
 * Rounded to cents; accounts whose change nets to zero are left out (no write).
 */
export function balanceDeltas(before: readonly BalanceEffect[], after: readonly BalanceEffect[]): Map<string, number> {
  const sums = new Map<string, number>();
  const add = (accountId: string, v: number) => sums.set(accountId, (sums.get(accountId) ?? 0) + v);
  for (const t of before) add(t.accountId, -balanceEffect(t.type, t.amount));
  for (const t of after) add(t.accountId, balanceEffect(t.type, t.amount));
  const out = new Map<string, number>();
  for (const [id, v] of sums) if (round2(v) !== 0) out.set(id, round2(v));
  return out;
}
