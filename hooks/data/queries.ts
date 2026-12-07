'use client';

/**
 * Query hooks: the only way screens read Firestore. Repositories are imported here and in mutations.ts only
 * (ESLint bans `@/core/repositories/*` in app/ and components/). Keys: app/_providers/queryKeys.ts.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { BackupData, ImportBank } from '@/core/models';
import { useAuth } from '@/app/_providers/AuthProvider';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import { accountRepository } from '@/core/repositories/AccountRepository';
import { backupRepository } from '@/core/repositories/BackupRepository';
import { budgetRepository } from '@/core/repositories/BudgetRepository';
import { categoryRepository } from '@/core/repositories/CategoryRepository';
import { importBatchRepository } from '@/core/repositories/ImportBatchRepository';
import { importedTransactionRepository } from '@/core/repositories/ImportedTransactionRepository';
import { scheduledTransactionRepository } from '@/core/repositories/ScheduledTransactionRepository';
import { tagRepository } from '@/core/repositories/TagRepository';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import { userSettingsRepository } from '@/core/repositories/UserSettingsRepository';
import { wishlistItemRepository } from '@/core/repositories/WishlistItemRepository';
import { wishlistRepository } from '@/core/repositories/WishlistRepository';

/** Signed-in user's id, or '' (queries stay disabled until there is one). */
export function useUid(): string {
  return useAuth().user?.uid ?? '';
}

/**
 * Every Firestore document a query returns is a billed read against the daily quota of the free plan. Queries are
 * fresh for 5 minutes (the client default) instead of being read again on every screen mount; the app's own writes
 * refresh them at once (INVALIDATES) or patch them (transactions, PATCHES_TRANSACTIONS). Changes made on another
 * device show after that window, on a reload past it, or on returning to the tab past it; transactions sooner,
 * through the change check (use-transactions-sync.ts).
 */

/**
 * The transactions list is the big one (one read per transaction): patched after own writes, and changes from other
 * devices are merged in by a cheap check (`useTransactionsSync`, TNX-121), so a full read is needed only twice a day.
 */
export const TRANSACTIONS_STALE_MS = 12 * 60 * 60 * 1000;

/** Accounts are a handful of documents and carry the balances other devices change: fresh for one minute. */
export const ACCOUNTS_STALE_MS = 60 * 1000;

/** Dev only: adds `n` billed reads under `name` to `window.__tinexReads` (TNX-120 measurements; nothing in production). */
export function countReads(name: string, n: number): void {
  if (process.env.NODE_ENV === 'production') return;
  const g = globalThis as unknown as { __tinexReads?: Record<string, number> };
  const reads = (g.__tinexReads ??= {});
  reads[name] = (reads[name] ?? 0) + n;
  reads.total = (reads.total ?? 0) + n;
}

/** Wraps a query read with `countReads` (a query that returns nothing still costs one read). */
function counted<T>(name: string, read: () => Promise<T[]>): () => Promise<T[]> {
  if (process.env.NODE_ENV === 'production') return read;
  return async () => {
    const docs = await read();
    countReads(name, Math.max(docs.length, 1));
    return docs;
  };
}

export function useTransactionsQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.transactions(uid),
    queryFn: counted('transactions', () => transactionRepository.getByUserId(uid)),
    enabled: !!uid,
    staleTime: TRANSACTIONS_STALE_MS,
  });
}

export function useAccountsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.accounts(uid), queryFn: counted('accounts', () => accountRepository.getByUserId(uid)), enabled: !!uid, staleTime: ACCOUNTS_STALE_MS });
}

export function useCategoriesQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.categories(uid),
    queryFn: counted('categories', async () => {
      const cats = await categoryRepository.getByUserId(uid);
      if (cats.length > 0) return cats;
      // The list is read from the server (an offline read fails, TNX-127). Seed defaults only when the server
      // confirms the user has no categories — otherwise they get duplicated.
      let hasOnServer: boolean;
      try {
        hasOnServer = await categoryRepository.hasAnyOnServer(uid);
      } catch {
        return cats;
      }
      if (!hasOnServer) await categoryRepository.createDefaultCategories(uid);
      return categoryRepository.getByUserId(uid);
    }),
    enabled: !!uid,
  });
}

export function useTagsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.tags(uid), queryFn: counted('tags', () => tagRepository.getByUserId(uid)), enabled: !!uid });
}

export function useUserSettingsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.userSettings(uid), queryFn: () => userSettingsRepository.getOrCreate(uid), enabled: !!uid });
}

export function useScheduledQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.scheduledTransactions(uid),
    queryFn: counted('scheduled', () => scheduledTransactionRepository.getAllByUserId(uid)),
    enabled: !!uid,
  });
}

export function useBudgetsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.budgets(uid), queryFn: counted('budgets', () => budgetRepository.getByUserId(uid)), enabled: !!uid });
}

export function useWishlistsQuery() {
  const uid = useUid();
  // Kept in the persisted cache (TNX-136): Home's Available counts wishes of existing lists only and must open
  // offline. Timestamps come back as `{ seconds, nanoseconds }`; readers use `toDate`, which reads both.
  return useQuery({ queryKey: QUERY_KEYS.wishlists(uid), queryFn: counted('wishlists', () => wishlistRepository.getAll(uid)), enabled: !!uid });
}

export function useWishlistItemsQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.wishlistItems(uid),
    queryFn: counted('wishlistItems', () => wishlistItemRepository.getByUserId(uid)),
    enabled: !!uid,
    // Kept in the persisted cache (TNX-136): Home's Available waits for it, and must open offline. Its Timestamps
    // come back as `{ seconds, nanoseconds }`; every reader goes through `toWish` / `toDate`, which read both.
  });
}

/** Statement imports, newest first (Import · «Recent imports»). Dates are Date objects: kept in memory only. */
export function useImportBatchesQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.importBatches(uid),
    queryFn: counted('importBatches', () => importBatchRepository.getByUserId(uid)),
    enabled: !!uid,
    meta: { persist: false },
  });
}

/**
 * Reads, when a statement is opened, which of its rows were imported before: hash → id of the transaction the
 * row created. Always fresh from Firestore (a row imported a minute ago counts), kept in memory only.
 */
export function useImportedHashes(): (bank: ImportBank) => Promise<Record<string, string>> {
  const uid = useUid();
  const queryClient = useQueryClient();
  return useCallback(
    (bank: ImportBank) => {
      if (!uid) return Promise.reject(new Error('Not signed in'));
      return queryClient.fetchQuery({
        queryKey: [...QUERY_KEYS.importedTransactions(uid), bank],
        queryFn: () => importedTransactionRepository.getImportedMap(uid, bank),
        meta: { persist: false },
        staleTime: 0,
      });
    },
    [uid, queryClient],
  );
}

/** Settings · Export backup: reads everything fresh from Firestore when called (not cached). */
export function useBackupReader(): () => Promise<BackupData> {
  const uid = useUid();
  return useCallback(() => (uid ? backupRepository.collect(uid) : Promise.reject(new Error('Not signed in'))), [uid]);
}
