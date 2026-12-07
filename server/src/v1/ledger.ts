import { randomUUID } from 'node:crypto';
import { FieldValue, Timestamp, type DocumentReference, type Firestore, type Query, type Transaction as FsTransaction, type WriteBatch } from 'firebase-admin/firestore';
import {
  DEFAULT_CATEGORIES,
  SYSTEM_CATEGORIES,
  type Account,
  type Budget,
  type Category,
  type CreateTransactionInput,
  type Currency,
  type ScheduledTransaction,
  type Transaction,
  type UpdateTransactionInput,
} from '@/core/models';
import { balanceDeltas } from '@/core/repositories/balance-deltas';
import { buildFinanceData, isTransferCategory, type FinanceInput, type FinanceWish, type TransferView } from '@/modules/finance';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { UserData } from '../user-data';
import { badRequest, notFound } from './http';
import { toAccount, toBudget, toCategory, toScheduled, toTransaction } from './map';
import type { ReadCost, TransactionsCache } from './tx-cache';

/** Firestore allows 500 writes per batch. */
const BATCH_SIZE = 450;
/** `in` queries take up to 30 values. */
const IN_LIMIT = 30;

const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export interface Page<T> {
  items: T[];
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

/**
 * The caller's data with the app's write rules (core/repositories), on firebase-admin. Every read is filtered by
 * the caller's uid (UserData, or a `userId ==` query); every write starts from a document checked to be the
 * caller's. Transactions and their balance changes are written in one batch with `increment` (TNX-119); every
 * transaction write sets `updatedAt` (other devices pick changes up by it, TNX-121).
 */
export class Ledger {
  readonly data: UserData;

  constructor(
    private readonly db: Firestore,
    readonly uid: string,
  ) {
    this.data = new UserData(db, uid);
  }

  private col(name: string) {
    return this.db.collection(name);
  }

  private mine(name: string): Query {
    return this.col(name).where('userId', '==', this.uid);
  }

  /* ---------- reads ---------- */

  async baseCurrency(): Promise<Currency> {
    const snap = await this.col(C.USER_SETTINGS).doc(this.uid).get();
    return (snap.data()?.baseCurrency as Currency | undefined) ?? 'USD';
  }

  async accounts(): Promise<Account[]> {
    const snap = await this.mine(C.ACCOUNTS).get();
    return snap.docs
      .map((d) => toAccount({ ...d.data(), id: d.id }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt.getTime() - b.createdAt.getTime());
  }

  async account(id: string): Promise<Account> {
    const d = await this.data.get(C.ACCOUNTS, id);
    if (!d) throw notFound('account');
    return toAccount(d);
  }

  async categories(): Promise<Category[]> {
    const snap = await this.mine(C.CATEGORIES).get();
    return snap.docs.map((d) => toCategory({ ...d.data(), id: d.id })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async category(id: string): Promise<Category> {
    const d = await this.data.get(C.CATEGORIES, id);
    if (!d) throw notFound('category');
    return toCategory(d);
  }

  async transaction(id: string): Promise<Transaction> {
    const d = await this.data.get(C.TRANSACTIONS, id);
    if (!d) throw notFound('transaction');
    return toTransaction(d);
  }

  /** Active budgets (a deleted budget is switched off, as in the app). */
  async budgets(): Promise<Budget[]> {
    const snap = await this.mine(C.BUDGETS).where('isActive', '==', true).get();
    return snap.docs.map((d) => toBudget({ ...d.data(), id: d.id }));
  }

  async scheduled(): Promise<ScheduledTransaction[]> {
    const snap = await this.mine(C.SCHEDULED_TRANSACTIONS).get();
    return snap.docs.map((d) => toScheduled({ ...d.data(), id: d.id })).sort((a, b) => a.nextDate.getTime() - b.nextDate.getTime());
  }

  /** Price, currency and status of every wishlist item and the existing lists: confirmed wishes are taken off Available (TNX-136). */
  async wishlistItemsForFinance(): Promise<{ items: FinanceWish[]; lists: { id: string }[] }> {
    const [items, lists] = await Promise.all([this.mine(C.WISHLIST_ITEMS).get(), this.mine(C.WISHLISTS).get()]);
    return {
      items: items.docs.map((d) => {
        const w = d.data();
        return { amount: Number(w.amount) || 0, currency: w.currency, status: w.status, isConfirmed: w.isConfirmed, wishlistId: w.wishlistId };
      }),
      // Items of a deleted list do not count (buildFinanceData), as on the Wishlists screen.
      lists: lists.docs.map((d) => ({ id: d.id })),
    };
  }

  /** Everything modules/finance needs, read as the app's query hooks read it (useFinanceData).
   * `wishes: false` skips the wishlists: only Available and Runway need them (TNX-136). */
  async financeInput(
    rates: Record<string, number>,
    cache: TransactionsCache,
    now = new Date(),
    cost?: ReadCost,
    { wishes = true }: { wishes?: boolean } = {},
  ): Promise<FinanceInput & { baseCurrency: Currency }> {
    const [accounts, transactions, categories, budgets, scheduled, wish, baseCurrency] = await Promise.all([
      this.accounts(),
      cache.get(this, now, cost),
      this.categories(),
      this.budgets(),
      this.scheduled(),
      wishes ? this.wishlistItemsForFinance() : Promise.resolve(undefined),
      this.baseCurrency(),
    ]);
    // One read per document returned (an empty query bills one), plus the settings document.
    const lists = [accounts, categories, budgets, scheduled, ...(wish ? [wish.items, wish.lists] : [])];
    if (cost) cost.reads += 1 + lists.reduce((n, l) => n + Math.max(1, l.length), 0);
    return { accounts, transactions, categories, budgets, scheduled, ...(wish ? { wishlistItems: wish.items, wishlists: wish.lists } : {}), rates, baseCurrency };
  }

  /**
   * A page of documents ordered by date, newest first, from `query` (already filtered by user). `keep` drops
   * documents after reading (transfer legs from the transactions list), so a page may hold fewer than `limit`.
   */
  async page<T>(query: Query, limit: number, cursor: string | undefined, map: (d: Transaction) => T | null): Promise<Page<T>> {
    let q = query.orderBy('date', 'desc');
    if (cursor) {
      const id = decodeCursor(cursor);
      const after = id ? await this.col(C.TRANSACTIONS).doc(id).get() : null;
      if (!after?.exists || after.data()?.userId !== this.uid) throw badRequest('cursor: not a cursor from this list');
      q = q.startAfter(after);
    }
    const snap = await q.limit(limit).get();
    const items = snap.docs.map((d) => map(toTransaction({ ...d.data(), id: d.id }))).filter((x): x is T => x !== null);
    const last = snap.docs[snap.docs.length - 1];
    return { items, nextCursor: snap.size === limit && last ? encodeCursor(last.id) : null };
  }

  transactionsQuery(f: { accountId?: string; categoryId?: string; from?: Date; to?: Date }): Query {
    let q = this.mine(C.TRANSACTIONS);
    if (f.accountId) q = q.where('accountId', '==', f.accountId);
    if (f.categoryId) q = q.where('categoryId', '==', f.categoryId);
    if (f.from) q = q.where('date', '>=', Timestamp.fromDate(f.from));
    if (f.to) q = q.where('date', '<', Timestamp.fromDate(f.to));
    return q;
  }

  /* ---------- transactions ---------- */

  /** Creates transactions (one, or a transfer pair) and their balance changes in one batch; ids in input order. */
  async createTransactions(
    items: { input: CreateTransactionInput; currency: Currency }[],
    /** More writes for the same batch, given the new ids (the bank notification that became the transaction). */
    extra?: (batch: WriteBatch, ids: string[]) => void,
  ): Promise<string[]> {
    await this.assertAccounts(items.map((i) => i.input.accountId));
    const batch = this.db.batch();
    const now = Timestamp.now();
    const ids = items.map(({ input, currency }) => {
      const ref = this.col(C.TRANSACTIONS).doc();
      batch.create(ref, this.txDocument(input, currency, now));
      return ref.id;
    });
    this.addBalanceChanges(batch, balanceDeltas([], items.map((i) => i.input)), now);
    extra?.(batch, ids);
    await batch.commit();
    return ids;
  }

  /**
   * Updates transactions (one, or both legs of a transfer) and moves their balance effect, atomically: the old
   * effect leaves the old account, the new one lands on the new account.
   */
  async updateTransactions(inputs: UpdateTransactionInput[]): Promise<void> {
    await this.assertAccounts(inputs.map((i) => i.accountId).filter((x): x is string => !!x));
    await this.db.runTransaction(async (tx) => {
      const olds = await this.readOwn(tx, inputs.map((i) => i.id));
      if (olds.some((o) => !o)) throw notFound('transaction');
      const live = await this.liveAccounts(tx, [...olds.map((o) => o!.accountId), ...inputs.map((i) => i.accountId ?? '')].filter(Boolean));
      const now = Timestamp.now();
      const after = inputs.map((input, i) => {
        const { id, ...fields } = input;
        const updates: Record<string, unknown> = { updatedAt: now };
        for (const [k, v] of Object.entries(fields)) if (v !== undefined) updates[k] = v;
        if (fields.date) updates.date = Timestamp.fromDate(fields.date);
        if ('fee' in input && input.fee === undefined) updates.fee = FieldValue.delete();
        tx.update(this.col(C.TRANSACTIONS).doc(id), updates);
        const old = olds[i]!;
        return { accountId: fields.accountId ?? old.accountId, type: fields.type ?? old.type, amount: fields.amount ?? old.amount };
      });
      for (const [accountId, delta] of balanceDeltas(olds as Transaction[], after)) {
        if (live.has(accountId)) tx.update(this.col(C.ACCOUNTS).doc(accountId), { balance: FieldValue.increment(delta), updatedAt: now });
      }
    });
  }

  /**
   * Deletes transactions (one, or a transfer pair) with their `importedTransactions` records (the statement row
   * can be imported again) and their balance effect, atomically. Returns how many were deleted.
   */
  async deleteTransactions(ids: string[]): Promise<number> {
    const records = (
      await Promise.all(chunks(ids, IN_LIMIT).map((part) => this.mine(C.IMPORTED_TRANSACTIONS).where('transactionId', 'in', part).get()))
    ).flatMap((s) => s.docs.map((d) => d.ref));
    return this.db.runTransaction(async (tx) => {
      const olds = (await this.readOwn(tx, ids)).filter((t): t is Transaction => !!t);
      if (olds.length === 0) return 0;
      const live = await this.liveAccounts(tx, olds.map((t) => t.accountId));
      const now = Timestamp.now();
      for (const t of olds) tx.delete(this.col(C.TRANSACTIONS).doc(t.id));
      for (const ref of records) tx.delete(ref);
      for (const [accountId, delta] of balanceDeltas(olds, [])) {
        if (live.has(accountId)) tx.update(this.col(C.ACCOUNTS).doc(accountId), { balance: FieldValue.increment(delta), updatedAt: now });
      }
      return olds.length;
    });
  }

  /** The caller's transactions by id, read inside a Firestore transaction; another user's reads as missing. */
  private async readOwn(tx: FsTransaction, ids: string[]): Promise<(Transaction | null)[]> {
    if (ids.length === 0) return [];
    const snaps = await tx.getAll(...ids.map((id) => this.col(C.TRANSACTIONS).doc(id)));
    return snaps.map((s) => (s.exists && s.data()?.userId === this.uid ? toTransaction({ ...s.data(), id: s.id }) : null));
  }

  /** Which of these accounts still exist (a leg left by an old account delete must not fail the batch). */
  private async liveAccounts(tx: FsTransaction, ids: string[]): Promise<Set<string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Set();
    const snaps = await tx.getAll(...unique.map((id) => this.col(C.ACCOUNTS).doc(id)));
    return new Set(snaps.filter((s) => s.exists && s.data()?.userId === this.uid).map((s) => s.id));
  }

  /** 404 unless every account is the caller's. */
  private async assertAccounts(ids: string[]): Promise<void> {
    await Promise.all([...new Set(ids)].map((id) => this.account(id)));
  }

  private txDocument(input: CreateTransactionInput, currency: Currency, now: Timestamp) {
    const doc: Record<string, unknown> = {
      userId: this.uid,
      accountId: input.accountId,
      amount: input.amount,
      currency,
      type: input.type,
      categoryId: input.categoryId,
      description: input.description,
      date: Timestamp.fromDate(input.date),
      tags: input.tags || [],
      createdAt: now,
      updatedAt: now,
    };
    if (input.sourceName) doc.sourceName = input.sourceName;
    if (input.merchantName) doc.merchantName = input.merchantName;
    if (input.notes) doc.notes = input.notes;
    if (input.excludeFromAnalytics !== undefined) doc.excludeFromAnalytics = input.excludeFromAnalytics;
    if (input.exchangeRate !== undefined) doc.exchangeRate = input.exchangeRate;
    if (input.fee !== undefined) doc.fee = input.fee;
    if (input.pairId !== undefined) doc.pairId = input.pairId;
    if (input.marketRate !== undefined) doc.marketRate = input.marketRate;
    if (input.notificationId) doc.notificationId = input.notificationId;
    return doc;
  }

  private addBalanceChanges(batch: WriteBatch, deltas: Map<string, number>, now: Timestamp): void {
    for (const [accountId, delta] of deltas) {
      batch.update(this.col(C.ACCOUNTS).doc(accountId), { balance: FieldValue.increment(delta), updatedAt: now });
    }
  }

  /* ---------- transfers ---------- */

  /** The Transfer Out category, or null when this user has none yet (reads never create it). */
  async transferOutCategoryId(): Promise<string | null> {
    return (await this.categories()).find((c) => c.name === SYSTEM_CATEGORIES.TRANSFER_OUT)?.id ?? null;
  }

  /** Ids of the Transfer Out / Transfer In categories, created (as the app does on first start) when missing. */
  async transferCategoryIds(): Promise<{ outCategoryId: string; inCategoryId: string }> {
    const cats = await this.categories();
    const find = (name: string) => cats.find((c) => c.name === name)?.id;
    let outCategoryId = find(SYSTEM_CATEGORIES.TRANSFER_OUT);
    let inCategoryId = find(SYSTEM_CATEGORIES.TRANSFER_IN);
    const now = Timestamp.now();
    const make = async (name: string) => {
      const def = DEFAULT_CATEGORIES.find((c) => c.name === name)!;
      const ref = this.col(C.CATEGORIES).doc();
      await ref.create({ userId: this.uid, name: def.name, type: def.type, icon: def.icon, color: def.color, isDefault: true, createdAt: now, updatedAt: now });
      return ref.id;
    };
    outCategoryId ??= await make(SYSTEM_CATEGORIES.TRANSFER_OUT);
    inCategoryId ??= await make(SYSTEM_CATEGORIES.TRANSFER_IN);
    return { outCategoryId, inCategoryId };
  }

  /** Transfers built from their legs by modules/finance (the same pairing the app's screens use). */
  async transfersFromLegs(legs: Transaction[]): Promise<TransferView[]> {
    if (legs.length === 0) return [];
    const data = buildFinanceData({ accounts: [], transactions: legs, categories: await this.categories(), rates: { USD: 1 }, baseCurrency: 'USD' });
    return data.transfers;
  }

  /** Both legs of a transfer (by its id, the pair id), oldest documents without a pair id included by leg id. */
  async transferLegs(id: string): Promise<Transaction[]> {
    const snap = await this.mine(C.TRANSACTIONS).where('pairId', '==', id).get();
    const legs = snap.docs.map((d) => toTransaction({ ...d.data(), id: d.id }));
    if (legs.length > 0) return legs;
    const single = await this.data.get(C.TRANSACTIONS, id);
    if (!single || single.pairId) return [];
    const cats = await this.categories();
    const t = toTransaction(single);
    return cats.some((c) => c.id === t.categoryId && isTransferCategory(c)) ? [t] : [];
  }

  /** Partner legs of a page of Transfer Out legs. */
  async partnerLegs(outs: Transaction[]): Promise<Transaction[]> {
    const pairIds = [...new Set(outs.map((t) => t.pairId).filter((p): p is string => !!p))];
    const snaps = await Promise.all(chunks(pairIds, IN_LIMIT).map((part) => this.mine(C.TRANSACTIONS).where('pairId', 'in', part).get()));
    const seen = new Set(outs.map((t) => t.id));
    return snaps.flatMap((s) => s.docs.filter((d) => !seen.has(d.id)).map((d) => toTransaction({ ...d.data(), id: d.id })));
  }

  /* ---------- accounts ---------- */

  async createAccount(fields: Record<string, unknown> & { isDefault?: boolean }): Promise<string> {
    const now = Timestamp.now();
    const ref = this.col(C.ACCOUNTS).doc();
    const batch = this.db.batch();
    const doc: Record<string, unknown> = { ...defined(fields), isDefault: fields.isDefault ?? false, userId: this.uid, createdAt: now, updatedAt: now };
    if (!fields.archived) delete doc.archived;
    batch.create(ref, doc);
    if (fields.isDefault) await this.unsetDefault(batch, ref.id, now);
    await batch.commit();
    return ref.id;
  }

  /** Field changes; `balanceChange` is written with `increment` (another device's writes in between are kept). */
  async updateAccount(id: string, fields: Record<string, unknown>, balanceChange?: number): Promise<void> {
    const now = Timestamp.now();
    const batch = this.db.batch();
    const updates: Record<string, unknown> = { ...defined(fields), updatedAt: now };
    if (balanceChange !== undefined && Math.round(balanceChange * 100) !== 0) updates.balance = FieldValue.increment(Math.round(balanceChange * 100) / 100);
    batch.update(this.col(C.ACCOUNTS).doc(id), updates);
    if (fields.isDefault === true) await this.unsetDefault(batch, id, now);
    await batch.commit();
  }

  private async unsetDefault(batch: WriteBatch, keep: string, now: Timestamp) {
    const others = await this.mine(C.ACCOUNTS).where('isDefault', '==', true).get();
    for (const d of others.docs) if (d.id !== keep) batch.update(d.ref, { isDefault: false, updatedAt: now });
  }

  /** The account's own transactions (transfer legs on it included). */
  async accountTransactions(id: string): Promise<Transaction[]> {
    const snap = await this.mine(C.TRANSACTIONS).where('accountId', '==', id).get();
    return snap.docs.map((d) => toTransaction({ ...d.data(), id: d.id }));
  }

  /** Does anything point to this account (its currency then needs the app's conversion of the history). */
  async accountHasHistory(id: string): Promise<boolean> {
    const [tx, sched] = await Promise.all([
      this.mine(C.TRANSACTIONS).where('accountId', '==', id).limit(1).get(),
      this.mine(C.SCHEDULED_TRANSACTIONS).where('accountId', '==', id).limit(1).get(),
    ]);
    return !tx.empty || !sched.empty;
  }

  /**
   * Deletes an account with all its history, as the app does (AccountRepository.delete, A1): its transactions,
   * the other leg of each of its transfers (that account gets the money back), their import records and its
   * scheduled payments; the account document last.
   */
  async deleteAccount(id: string): Promise<void> {
    await this.account(id);
    const own = await this.mine(C.TRANSACTIONS).where('accountId', '==', id).get();
    const pairIds = [...new Set(own.docs.map((d) => d.data().pairId as string | undefined).filter((p): p is string => !!p))];
    const partners: { ref: DocumentReference; id: string; accountId: string; amount: number; type: string }[] = [];
    for (const part of chunks(pairIds, IN_LIMIT)) {
      const legs = await this.mine(C.TRANSACTIONS).where('pairId', 'in', part).get();
      for (const d of legs.docs) {
        const t = d.data();
        if (t.accountId !== id) partners.push({ ref: d.ref, id: d.id, accountId: t.accountId, amount: t.amount, type: t.type });
      }
    }
    const txIds = [...own.docs.map((d) => d.id), ...partners.map((p) => p.id)];
    const imported: DocumentReference[] = [];
    for (const part of chunks(txIds, IN_LIMIT)) {
      const rec = await this.mine(C.IMPORTED_TRANSACTIONS).where('transactionId', 'in', part).get();
      imported.push(...rec.docs.map((d) => d.ref));
    }
    const scheduled = await this.mine(C.SCHEDULED_TRANSACTIONS).where('accountId', '==', id).get();

    const back = balanceDeltas(partners, []);
    const live = new Set((await this.accounts()).map((a) => a.id));
    const now = Timestamp.now();
    const ops: ((b: WriteBatch) => void)[] = [
      ...own.docs.map((d) => (b: WriteBatch) => b.delete(d.ref)),
      ...partners.map((p) => (b: WriteBatch) => b.delete(p.ref)),
      ...imported.map((r) => (b: WriteBatch) => b.delete(r)),
      ...scheduled.docs.map((d) => (b: WriteBatch) => b.delete(d.ref)),
      ...[...back]
        .filter(([accountId]) => live.has(accountId) && accountId !== id)
        .map(([accountId, delta]) => (b: WriteBatch) => b.update(this.col(C.ACCOUNTS).doc(accountId), { balance: FieldValue.increment(delta), updatedAt: now })),
    ];
    await this.commitInChunks(ops);
    await this.col(C.ACCOUNTS).doc(id).delete();
  }

  private async commitInChunks(ops: ((b: WriteBatch) => void)[]): Promise<void> {
    for (const part of chunks(ops, BATCH_SIZE)) {
      const batch = this.db.batch();
      part.forEach((op) => op(batch));
      await batch.commit();
    }
  }

  /* ---------- categories ---------- */

  /** Transactions, scheduled payments, wishes (the old app needs their category) and the budget that use a category. */
  async categoryUsage(id: string): Promise<{ transactions: number; scheduled: number; wishes: number; budget: boolean }> {
    const [tx, sched, wishes, budget] = await Promise.all([
      this.mine(C.TRANSACTIONS).where('categoryId', '==', id).count().get(),
      this.mine(C.SCHEDULED_TRANSACTIONS).where('categoryId', '==', id).count().get(),
      this.mine(C.WISHLIST_ITEMS).where('categoryId', '==', id).count().get(),
      this.mine(C.BUDGETS).where('categoryId', '==', id).where('isActive', '==', true).limit(1).get(),
    ]);
    return { transactions: tx.data().count, scheduled: sched.data().count, wishes: wishes.data().count, budget: !budget.empty };
  }

  /**
   * «Merge X into…» (CategoryMergeRepository): transactions, scheduled payments, wishes and presets move to
   * `intoId`; the budget moves too when the target has none, otherwise it is deleted; the category goes last.
   */
  async mergeCategory(fromId: string, intoId: string): Promise<{ moved: Record<string, number> }> {
    const updates: { ref: DocumentReference; data: Record<string, unknown> }[] = [];
    const deletes: DocumentReference[] = [];
    const moved: Record<string, number> = {};
    const now = Timestamp.now();
    for (const name of [C.TRANSACTIONS, C.SCHEDULED_TRANSACTIONS, C.WISHLIST_ITEMS]) {
      const snap = await this.mine(name).where('categoryId', '==', fromId).get();
      for (const d of snap.docs) updates.push({ ref: d.ref, data: { categoryId: intoId, updatedAt: now } });
      moved[name] = snap.size;
    }
    const budgets = await this.mine(C.BUDGETS).get();
    const source = budgets.docs.filter((d) => d.data().categoryId === fromId);
    const targetHasBudget = budgets.docs.some((d) => d.data().categoryId === intoId && d.data().isActive !== false);
    for (const d of source) {
      if (targetHasBudget) deletes.push(d.ref);
      else updates.push({ ref: d.ref, data: { categoryId: intoId } });
    }
    const presets = await this.mine(C.ANALYTICS_PRESETS).get();
    for (const d of presets.docs) {
      const ids = (d.data().categoryIds as string[] | undefined) ?? [];
      if (ids.includes(fromId)) updates.push({ ref: d.ref, data: { categoryIds: [...new Set(ids.map((x) => (x === fromId ? intoId : x)))] } });
    }
    await this.commitInChunks(updates.map((u) => (b: WriteBatch) => b.update(u.ref, u.data)));
    await this.commitInChunks([...deletes, this.col(C.CATEGORIES).doc(fromId)].map((r) => (b: WriteBatch) => b.delete(r)));
    return { moved };
  }

  /* ---------- wishlists ---------- */

  /** Deletes a list with its wishes (the app's useDeleteWishlist). */
  async deleteWishlist(id: string): Promise<void> {
    const items = await this.mine(C.WISHLIST_ITEMS).where('wishlistId', '==', id).get();
    await this.commitInChunks([...items.docs.map((d) => d.ref), this.col(C.WISHLISTS).doc(id)].map((r) => (b: WriteBatch) => b.delete(r)));
  }

  async wishes(wishlistId: string) {
    const snap = await this.mine(C.WISHLIST_ITEMS).where('wishlistId', '==', wishlistId).get();
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  }

  newId(): string {
    return randomUUID();
  }
}

/** Fields with a value (Firestore rejects undefined). */
export const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

const encodeCursor = (id: string) => Buffer.from(id, 'utf8').toString('base64url');
const decodeCursor = (cursor: string): string | null => {
  try {
    const id = Buffer.from(cursor, 'base64url').toString('utf8');
    return /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : null;
  } catch {
    return null;
  }
};
