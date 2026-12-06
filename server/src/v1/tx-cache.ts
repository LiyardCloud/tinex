import { Timestamp } from 'firebase-admin/firestore';
import type { Transaction } from '@/core/models';
import { decideSync, syncCursor } from '@/hooks/data/tx-sync';
import { applyTxChange } from '@/hooks/data/tx-cache';
import type { Ledger } from './ledger';
import { toTransaction } from './map';

/**
 * Each caller's transactions kept in memory between requests, so the numbers (/v1/summary, account balances)
 * do not read every transaction each time. Before use the list is checked the way the app checks its own cache
 * (TNX-121, hooks/data/tx-sync.ts): `count()` + documents with `updatedAt` past the cursor, ~2 reads when nothing
 * changed; new and edited ones are merged, a deletion elsewhere (count differs) reads the list again.
 */
/**
 * The app's order (TransactionRepository.getByUserId: `date` desc, then the document id desc, as Firestore breaks
 * ties). Money sums follow it, and float sums depend on the order: the same order gives Home's cents.
 */
export const appOrder = (list: Transaction[]) =>
  list.sort((a, b) => b.date.getTime() - a.date.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

/** Documents read, for the notification run log (an estimate of what Firestore bills). */
export interface ReadCost {
  reads: number;
}

export class TransactionsCache {
  private readonly entries = new Map<string, { list: Transaction[]; syncedAt: number }>();

  constructor(private readonly maxUsers = 200) {}

  /** `cost.reads` grows by the documents read (Firestore bills an empty query or a count as one read). */
  async get(ledger: Ledger, now = new Date(), cost?: ReadCost): Promise<Transaction[]> {
    const started = now.getTime();
    const entry = this.entries.get(ledger.uid);
    if (entry) {
      const base = ledger.transactionsQuery({});
      const [count, changed] = await Promise.all([
        base.count().get().then((s) => s.data().count),
        base
          .where('updatedAt', '>', Timestamp.fromDate(syncCursor(entry.syncedAt, now)))
          .get()
          .then((s) => s.docs.map((d) => toTransaction({ ...d.data(), id: d.id }))),
      ]);
      if (cost) cost.reads += Math.max(1, Math.ceil(count / 1000)) + Math.max(1, changed.length);
      const decision = decideSync(entry.list, changed, count);
      if (decision.kind !== 'full') {
        if (decision.kind === 'merge') entry.list = appOrder(decision.list);
        entry.syncedAt = started;
        this.touch(ledger.uid, entry);
        return entry.list;
      }
    }
    const snap = await ledger.transactionsQuery({}).get();
    if (cost) cost.reads += Math.max(1, snap.size);
    const list = appOrder(snap.docs.map((d) => toTransaction({ ...d.data(), id: d.id })));
    this.touch(ledger.uid, { list, syncedAt: started });
    return list;
  }

  /** Transactions this server just deleted: drop them, so the count still matches and no full read follows. */
  forget(uid: string, ids: string[]): void {
    const entry = this.entries.get(uid);
    if (entry) entry.list = applyTxChange(entry.list, { remove: ids });
  }

  /** Most recently used last; the oldest caller is dropped past `maxUsers`. */
  private touch(uid: string, entry: { list: Transaction[]; syncedAt: number }) {
    this.entries.delete(uid);
    this.entries.set(uid, entry);
    if (this.entries.size > this.maxUsers) this.entries.delete(this.entries.keys().next().value as string);
  }
}
