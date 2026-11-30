"use client";

import { useSyncExternalStore } from "react";
import { createStore } from "../persist";
import { createSeed, SEED_VERSION } from "./seed";
import type { Account, MockData, Transaction, Transfer } from "./types";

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
