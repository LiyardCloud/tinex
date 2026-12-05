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

// Data is fresh as soon as a mutation invalidates it; staleTime 0 also refetches in the background on mount.
const LIVE = { staleTime: 0 } as const;

export function useTransactionsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.transactions(uid), queryFn: () => transactionRepository.getByUserId(uid), enabled: !!uid, ...LIVE });
}

export function useAccountsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.accounts(uid), queryFn: () => accountRepository.getByUserId(uid), enabled: !!uid, ...LIVE });
}

export function useCategoriesQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.categories(uid),
    queryFn: async () => {
      const cats = await categoryRepository.getByUserId(uid);
      if (cats.length > 0) return cats;
      // getDocs can return an empty cached snapshot when offline. Seed defaults only when the server
      // confirms the user has no categories — otherwise they get duplicated.
      let hasOnServer: boolean;
      try {
        hasOnServer = await categoryRepository.hasAnyOnServer(uid);
      } catch {
        return cats;
      }
      if (!hasOnServer) await categoryRepository.createDefaultCategories(uid);
      return categoryRepository.getByUserId(uid);
    },
    enabled: !!uid,
    ...LIVE,
  });
}

export function useTagsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.tags(uid), queryFn: () => tagRepository.getByUserId(uid), enabled: !!uid, ...LIVE });
}

export function useUserSettingsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.userSettings(uid), queryFn: () => userSettingsRepository.getOrCreate(uid), enabled: !!uid, ...LIVE });
}

export function useScheduledQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.scheduledTransactions(uid),
    queryFn: () => scheduledTransactionRepository.getAllByUserId(uid),
    enabled: !!uid,
    ...LIVE,
  });
}

export function useBudgetsQuery() {
  const uid = useUid();
  return useQuery({ queryKey: QUERY_KEYS.budgets(uid), queryFn: () => budgetRepository.getByUserId(uid), enabled: !!uid, ...LIVE });
}

export function useWishlistsQuery() {
  const uid = useUid();
  // Wishlist models hold Firestore Timestamps, which do not survive the JSON cache: kept in memory only.
  return useQuery({ queryKey: QUERY_KEYS.wishlists(uid), queryFn: () => wishlistRepository.getAll(uid), enabled: !!uid, meta: { persist: false }, ...LIVE });
}

export function useWishlistItemsQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.wishlistItems(uid),
    queryFn: () => wishlistItemRepository.getByUserId(uid),
    enabled: !!uid,
    meta: { persist: false },
    ...LIVE,
  });
}

/** Statement imports, newest first (Import · «Recent imports»). Dates are Date objects: kept in memory only. */
export function useImportBatchesQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.importBatches(uid),
    queryFn: () => importBatchRepository.getByUserId(uid),
    enabled: !!uid,
    meta: { persist: false },
    ...LIVE,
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
