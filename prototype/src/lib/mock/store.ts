"use client";

import { useSyncExternalStore } from "react";
import { createStore } from "../persist";
import { convert } from "../rates";
import { createSeed, SEED_VERSION } from "./seed";
import type { Account, Budget, Category, Currency, ImportBatch, MockData, ScheduledPayment, Transaction, Transfer, Wishlist, WishlistItem } from "./types";

const KEY = "tinex-proto:data";

const store = createStore<MockData>(KEY, () => createSeed(), (d) => d.version === SEED_VERSION);

/** Returns null during SSR / before hydration. */
export function useMockData(): MockData | null {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
}

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const mockActions = {
  resetToSeed() {
    store.set(createSeed());
  },

  addTransaction(input: Omit<Transaction, "id" | "seq">) {
    store.set((d) => ({
      ...d,
      nextSeq: d.nextSeq + 1,
      transactions: [...d.transactions, { ...input, id: uid("tx"), seq: d.nextSeq }],
    }));
  },

  updateTransaction(id: string, patch: Partial<Omit<Transaction, "id" | "seq">>) {
    store.set((d) => ({
      ...d,
      transactions: d.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  },

  /** Undo for "Transaction deleted" (G1): puts the same transaction back, id and order included. */
  restoreTransaction(t: Transaction) {
    store.set((d) => (d.transactions.some((x) => x.id === t.id) ? d : { ...d, transactions: [...d.transactions, t] }));
  },

  deleteTransaction(id: string) {
    store.set((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== id) }));
  },

  addTransfer(input: Omit<Transfer, "id" | "seq">) {
    store.set((d) => ({
      ...d,
      nextSeq: d.nextSeq + 1,
      transfers: [...d.transfers, { ...input, id: uid("tr"), seq: d.nextSeq }],
    }));
  },

  addAccount(input: Omit<Account, "id">) {
    const id = uid("acc");
    store.set((d) => ({
      ...d,
      accounts: [...(input.isDefault ? d.accounts.map((a) => ({ ...a, isDefault: false })) : d.accounts), { ...input, id }],
    }));
    return id;
  },

  updateAccount(id: string, patch: Partial<Omit<Account, "id">>) {
    store.set((d) => ({
      ...d,
      accounts: d.accounts.map((a) => (a.id === id ? { ...a, ...patch } : patch.isDefault ? { ...a, isDefault: false } : a)),
    }));
  },

  /** Removes the account with its transactions, transfers and scheduled payments (prod left them orphaned — A1). */
  deleteAccount(id: string) {
    store.set((d) => ({
      ...d,
      accounts: d.accounts.filter((a) => a.id !== id),
      transactions: d.transactions.filter((t) => t.accountId !== id),
      transfers: d.transfers.filter((t) => t.fromAccountId !== id && t.toAccountId !== id),
      scheduled: d.scheduled.filter((s) => s.accountId !== id),
    }));
  },

  addBudget(input: Omit<Budget, "id">) {
    const id = uid("bud");
    store.set((d) => ({ ...d, budgets: [...d.budgets, { ...input, id }] }));
    return id;
  },

  updateBudget(id: string, patch: Partial<Omit<Budget, "id">>) {
    store.set((d) => ({ ...d, budgets: d.budgets.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  },

  deleteBudget(id: string) {
    store.set((d) => ({ ...d, budgets: d.budgets.filter((b) => b.id !== id) }));
  },

  addScheduled(input: Omit<ScheduledPayment, "id">) {
    const id = uid("sch");
    store.set((d) => ({ ...d, scheduled: [...d.scheduled, { ...input, id }] }));
    return id;
  },

  /** `endDate: undefined` in the patch clears it. */
  updateScheduled(id: string, patch: Partial<Omit<ScheduledPayment, "id">>) {
    store.set((d) => ({ ...d, scheduled: d.scheduled.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  },

  deleteScheduled(id: string) {
    store.set((d) => ({ ...d, scheduled: d.scheduled.filter((s) => s.id !== id) }));
  },

  addCategory(input: Omit<Category, "id">) {
    const id = uid("cat");
    store.set((d) => ({ ...d, categories: [...d.categories, { ...input, id }] }));
    return id;
  },

  updateCategory(id: string, patch: Partial<Omit<Category, "id">>) {
    store.set((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  },

  /**
   * Delete a category (C1 decision 01.12). With `moveTo` this is a merge: transactions and scheduled
   * payments move there; the budget moves too unless the target already has one (then it is dropped).
   * Prod deleted the category alone and left its transactions pointing at nothing.
   */
  deleteCategory(id: string, moveTo?: string) {
    store.set((d) => {
      const targetHasBudget = !!moveTo && d.budgets.some((b) => b.categoryId === moveTo);
      return {
        ...d,
        categories: d.categories.filter((c) => c.id !== id),
        transactions: moveTo ? d.transactions.map((t) => (t.categoryId === id ? { ...t, categoryId: moveTo } : t)) : d.transactions.filter((t) => t.categoryId !== id),
        scheduled: moveTo ? d.scheduled.map((x) => (x.categoryId === id ? { ...x, categoryId: moveTo } : x)) : d.scheduled.filter((x) => x.categoryId !== id),
        budgets: d.budgets.flatMap((b) => (b.categoryId !== id ? [b] : moveTo && !targetHasBudget ? [{ ...b, categoryId: moveTo }] : [])),
      };
    });
  },

  addWishlist(input: Omit<Wishlist, "id" | "items">) {
    const id = uid("wl");
    store.set((d) => ({ ...d, wishlists: [...d.wishlists, { ...input, id, items: [] }] }));
    return id;
  },

  updateWishlist(id: string, patch: Partial<Omit<Wishlist, "id" | "items">>) {
    store.set((d) => ({ ...d, wishlists: d.wishlists.map((w) => (w.id === id ? { ...w, ...patch } : w)) }));
  },

  /** Removes the list with its items. Bought items were never transactions, so nothing else changes. */
  deleteWishlist(id: string) {
    store.set((d) => ({ ...d, wishlists: d.wishlists.filter((w) => w.id !== id) }));
  },

  addWishItem(listId: string, input: Omit<WishlistItem, "id">) {
    const id = uid("wi");
    store.set((d) => ({ ...d, wishlists: d.wishlists.map((w) => (w.id === listId ? { ...w, items: [...w.items, { ...input, id }] } : w)) }));
    return id;
  },

  /** Moves the item when `listId` differs from its current list. `boughtAt` follows the status. */
  updateWishItem(id: string, patch: Partial<Omit<WishlistItem, "id">>, listId?: string) {
    store.set((d) => {
      const from = d.wishlists.find((w) => w.items.some((i) => i.id === id));
      const item = from?.items.find((i) => i.id === id);
      if (!from || !item) return d;
      const next: WishlistItem = { ...item, ...patch };
      if (next.status === "bought" && !next.boughtAt) next.boughtAt = new Date().toISOString();
      if (next.status !== "bought") delete next.boughtAt;
      const target = listId ?? from.id;
      return {
        ...d,
        wishlists: d.wishlists.map((w) => {
          let items = w.id === from.id ? w.items.filter((i) => i.id !== id) : w.items;
          if (w.id === target) items = w.id === from.id ? w.items.map((i) => (i.id === id ? next : i)) : [...items, next];
          return { ...w, items };
        }),
      };
    });
  },

  deleteWishItem(id: string) {
    store.set((d) => ({ ...d, wishlists: d.wishlists.map((w) => ({ ...w, items: w.items.filter((i) => i.id !== id) })) }));
  },

  /** Adds the statement rows as transactions tagged with the batch id, and the batch itself (IM1). */
  importTransactions(input: Omit<ImportBatch, "id" | "imported">, rows: Omit<Transaction, "id" | "seq" | "importId" | "accountId">[]) {
    const id = uid("imp");
    store.set((d) => ({
      ...d,
      nextSeq: d.nextSeq + rows.length,
      transactions: [...d.transactions, ...rows.map((r, i) => ({ ...r, accountId: input.accountId, importId: id, id: uid("tx"), seq: d.nextSeq + i }))],
      imports: [{ ...input, id, imported: rows.length }, ...d.imports],
    }));
    return id;
  },

  /** Undo a whole import: its transactions go, edits made to them since are lost too (IM1). */
  undoImport(id: string) {
    store.set((d) => ({ ...d, transactions: d.transactions.filter((t) => t.importId !== id), imports: d.imports.filter((b) => b.id !== id) }));
  },

  /** Settings → Restore backup: replaces everything with a file made by Export backup. */
  restoreBackup(data: MockData) {
    store.set({ ...data, version: SEED_VERSION });
  },

  /** Settings → Danger zone (prod "Delete All Transactions" also dropped import records). Accounts keep their starting balance. */
  deleteAllTransactions() {
    store.set((d) => ({ ...d, transactions: [], transfers: [], imports: [] }));
  },

  /**
   * Settings → Danger zone: back to a new user. Prod "Clear All Data" left budgets, wishlists and
   * scheduled payments behind; here everything goes and the default categories come back.
   */
  deleteAllData() {
    const seed = createSeed();
    store.set({ ...seed, accounts: [], transactions: [], transfers: [], budgets: [], scheduled: [], wishlists: [], imports: [] });
  },

  /**
   * Edit account → another currency (prod: Dev Panel "Convert Account Currency"). Every amount tied to
   * the account is converted at today's rate: starting balance, transactions, scheduled payments and
   * its side of transfers.
   */
  convertAccount(id: string, to: Currency) {
    store.set((d) => {
      const acc = d.accounts.find((a) => a.id === id);
      if (!acc || acc.currency === to) return d;
      const c = (n: number) => Math.round(convert(n, acc.currency, to) * 100) / 100;
      return {
        ...d,
        accounts: d.accounts.map((a) => (a.id === id ? { ...a, currency: to, initialBalance: c(a.initialBalance) } : a)),
        transactions: d.transactions.map((t) => (t.accountId === id ? { ...t, amount: c(t.amount) } : t)),
        scheduled: d.scheduled.map((s) => (s.accountId === id ? { ...s, amount: c(s.amount) } : s)),
        transfers: d.transfers.map((t) => ({
          ...t,
          ...(t.fromAccountId === id && { amountFrom: c(t.amountFrom), fee: c(t.fee) }),
          ...(t.toAccountId === id && { amountTo: c(t.amountTo) }),
        })),
      };
    });
  },

  deleteTransfer(id: string) {
    store.set((d) => ({ ...d, transfers: d.transfers.filter((t) => t.id !== id) }));
  },
};

/** Newest first; equal dates keep insertion order reversed (newest seq first). */
export function sortByDateDesc<T extends { date: string; seq: number }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => (a.date === b.date ? b.seq - a.seq : a.date < b.date ? 1 : -1));
}

/** Current balance: initial + everything dated up to now. Future items are a forecast, not balance. */
export function accountBalance(data: MockData, account: Account, now: Date = new Date()): number {
  const cutoff = now.toISOString();
  let sum = account.initialBalance;
  for (const t of data.transactions) {
    if (t.accountId !== account.id || t.date > cutoff) continue;
    sum += t.kind === "income" ? t.amount : -t.amount;
  }
  for (const tr of data.transfers) {
    if (tr.date > cutoff) continue;
    if (tr.fromAccountId === account.id) sum -= tr.amountFrom + tr.fee;
    if (tr.toAccountId === account.id) sum += tr.amountTo;
  }
  return Math.round(sum * 100) / 100;
}
