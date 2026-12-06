import type { CreateTransactionInput, Currency, Transaction, UpdateTransactionInput } from '@/core/models';

/**
 * The cached transactions list is patched after the app's own writes instead of being read again from Firestore:
 * a full read costs one document read per transaction (≈1 100 for a real account), a patch costs nothing.
 * The list keeps the repository order (newest date first). Pure helpers, tested in __tests__/hooks/data.
 */

/** What a write did to the transactions list. */
export interface TxChange {
  /** New or edited transactions (replace by id). */
  put?: Transaction[];
  /** Ids removed. */
  remove?: string[];
}

/** The document `TransactionRepository.create` just wrote, as `getByUserId` would read it back. */
export function txFromCreate(id: string, userId: string, input: CreateTransactionInput, currency: Currency | string, now: Date): Transaction {
  const tx: Transaction = {
    id,
    userId,
    accountId: input.accountId,
    amount: input.amount,
    currency: currency as Currency,
    type: input.type,
    categoryId: input.categoryId,
    description: input.description,
    date: input.date,
    tags: input.tags || [],
    createdAt: now,
    updatedAt: now,
  };
  // Same optional fields, same rules as the repository (empty strings are not stored).
  if (input.sourceName) tx.sourceName = input.sourceName;
  if (input.merchantName) tx.merchantName = input.merchantName;
  if (input.notes) tx.notes = input.notes;
  if (input.excludeFromAnalytics !== undefined) tx.excludeFromAnalytics = input.excludeFromAnalytics;
  if (input.exchangeRate !== undefined) tx.exchangeRate = input.exchangeRate;
  if (input.fee !== undefined) tx.fee = input.fee;
  if (input.pairId !== undefined) tx.pairId = input.pairId;
  if (input.marketRate !== undefined) tx.marketRate = input.marketRate;
  if (input.importId) tx.importId = input.importId;
  if (input.notificationId) tx.notificationId = input.notificationId;
  return tx;
}

/**
 * `old` after `TransactionRepository.update(input)`: defined fields overwrite, undefined ones are kept, except
 * `pairId` and `fee` given as undefined, which the repository deletes.
 */
export function txFromUpdate(old: Transaction, input: UpdateTransactionInput, now: Date): Transaction {
  const next: Transaction = { ...old, updatedAt: now };
  const target = next as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(input)) if (k !== 'id' && v !== undefined) target[k] = v;
  if ('pairId' in input && input.pairId === undefined) delete next.pairId;
  if ('fee' in input && input.fee === undefined) delete next.fee;
  return next;
}

/** Applies a change to the cached list; newest date first, like the repository query. */
export function applyTxChange(list: readonly Transaction[], change: TxChange): Transaction[] {
  const drop = new Set([...(change.remove ?? []), ...(change.put ?? []).map((t) => t.id)]);
  const next = list.filter((t) => !drop.has(t.id));
  next.push(...(change.put ?? []));
  return next.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * Edits for transactions that must be in the cache (an edit merges into the cached document). Returns null when
 * one is missing — the caller then reads the list again rather than guess.
 */
export function updatesChange(list: readonly Transaction[], inputs: UpdateTransactionInput[], now: Date): TxChange | null {
  const put: Transaction[] = [];
  for (const input of inputs) {
    const old = list.find((t) => t.id === input.id);
    if (!old) return null;
    put.push(txFromUpdate(old, input, now));
  }
  return { put };
}
