import type { Transaction } from '@/core/models';
import { applyTxChange } from './tx-cache';

/**
 * Change check for the cached transactions list (TNX-121): instead of reading every transaction again to see
 * what another device did, ask the server how many there are (`count()`, ~1 read per 1 000) and which ones changed
 * since the newest change we hold (`updatedAt > cursor`, 1 read when none). Pure helpers, tested in
 * __tests__/hooks/data/tx-sync.test.ts.
 */

/**
 * Look back this far behind the last moment we were in sync: devices stamp `updatedAt` with their own clocks.
 * Everything changed inside the margin is read again on each check (and dropped as unchanged), so it stays short.
 */
export const SYNC_MARGIN_MS = 2 * 60 * 1000;

/** Checks run at most this often (tab focus, screen changes). */
export const SYNC_MIN_INTERVAL_MS = 30 * 1000;

/**
 * Where to look for changes from: the last moment the cache matched the server — the newest `updatedAt` it holds,
 * the last full read or the last check (`syncedAt`, ms), whichever is later, never in the future (a device whose
 * clock runs ahead must not push it past real changes) — minus the clock margin.
 */
export function syncCursor(list: readonly Transaction[], syncedAt: number, now: Date): Date {
  let newest = syncedAt;
  for (const t of list) newest = Math.max(newest, t.updatedAt.getTime());
  return new Date(Math.min(newest, now.getTime()) - SYNC_MARGIN_MS);
}

export type SyncDecision =
  | { kind: 'same' }
  /** Changed or new transactions merged in; the count now matches. */
  | { kind: 'merge'; list: Transaction[]; changed: number }
  /** The count still differs after merging (something was deleted elsewhere): read the whole list. */
  | { kind: 'full' };

const sameTx = (a: Transaction, b: Transaction) =>
  a.updatedAt.getTime() === b.updatedAt.getTime() && a.amount === b.amount && a.accountId === b.accountId && a.date.getTime() === b.date.getTime();

/**
 * What to do with the server's answer. `changed` re-reads our own recent writes too (inside the margin); they
 * count as changes only when they differ from the cached copy.
 */
export function decideSync(cached: readonly Transaction[], changed: readonly Transaction[], serverCount: number): SyncDecision {
  const byId = new Map(cached.map((t) => [t.id, t]));
  const fresh = changed.filter((t) => {
    const mine = byId.get(t.id);
    return !mine || !sameTx(mine, t);
  });
  const list = fresh.length ? applyTxChange(cached, { put: fresh }) : [...cached];
  if (list.length !== serverCount) return { kind: 'full' };
  return fresh.length ? { kind: 'merge', list, changed: fresh.length } : { kind: 'same' };
}
