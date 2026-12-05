import type { QueryClient } from '@tanstack/react-query';
import { type EntityKey, QUERY_KEYS } from '@/app/_providers/queryKeys';

/**
 * What each mutation makes stale. Declared once, explicitly: a mutation that changes money elsewhere names every
 * entity it touches (a transaction moves an account balance; a category merge rewrites transactions, scheduled
 * payments, budgets and wishlist items), so every screen shows fresh data without a reload.
 */
export const INVALIDATES = {
  createTransaction: ['transactions', 'accounts'],
  updateTransaction: ['transactions', 'accounts'],
  /** Also drops its importedTransactions record (the row can be imported again). */
  deleteTransaction: ['transactions', 'accounts', 'importedTransactions'],
  createTransfer: ['transactions', 'accounts'],
  updateTransfer: ['transactions', 'accounts'],
  deleteTransfer: ['transactions', 'accounts', 'importedTransactions'],
  /** Undo of a delete: the same documents created again. */
  restoreTransactions: ['transactions', 'accounts'],

  createAccount: ['accounts'],
  updateAccount: ['accounts'],
  setDefaultAccount: ['accounts'],
  /** With its history: transactions, the other legs of its transfers (other balances) and scheduled payments. */
  deleteAccount: ['accounts', 'transactions', 'scheduledTransactions', 'importedTransactions'],
  /** New currency for an account with history: its transactions and scheduled payments are converted. */
  convertAccount: ['accounts', 'transactions', 'scheduledTransactions'],

  createCategory: ['categories'],
  updateCategory: ['categories'],
  deleteCategory: ['categories', 'transactions', 'scheduledTransactions', 'budgets'],
  /** Merge one category into another: its transactions, scheduled payments, budget and wishlist items move. */
  mergeCategories: ['categories', 'transactions', 'scheduledTransactions', 'budgets', 'wishlistItems'],

  createTag: ['tags'],
  updateTag: ['tags'],
  deleteTag: ['tags', 'transactions'],

  createBudget: ['budgets'],
  updateBudget: ['budgets'],
  deleteBudget: ['budgets'],

  createScheduled: ['scheduledTransactions'],
  updateScheduled: ['scheduledTransactions'],
  deleteScheduled: ['scheduledTransactions'],

  createWishlist: ['wishlists'],
  updateWishlist: ['wishlists'],
  deleteWishlist: ['wishlists', 'wishlistItems'],
  createWishlistItem: ['wishlistItems'],
  updateWishlistItem: ['wishlistItems'],
  deleteWishlistItem: ['wishlistItems'],

  /** Statement import (IM1): transactions, the account balance, their hashes and the import itself. */
  importStatement: ['transactions', 'accounts', 'importedTransactions', 'importBatches'],
  /** Undo of an import: the same entities, removed again. */
  undoImport: ['transactions', 'accounts', 'importedTransactions', 'importBatches'],

  updateSettings: ['userSettings'],

  /** Settings · Danger zone: transactions and transfers, balances back to the start, import hashes and history. */
  deleteAllTransactions: ['transactions', 'accounts', 'importedTransactions', 'importBatches'],
  /** Settings · Danger zone: every entity; categories come back as the defaults, the active preset is cleared. */
  deleteAllData: [
    'transactions', 'accounts', 'categories', 'tags', 'budgets', 'scheduledTransactions',
    'wishlists', 'wishlistItems', 'importedTransactions', 'importBatches', 'userSettings',
  ],
  /** Settings · Restore from backup: everything replaced, base currency and number format included. */
  restoreBackup: [
    'transactions', 'accounts', 'categories', 'tags', 'budgets', 'scheduledTransactions',
    'wishlists', 'wishlistItems', 'importedTransactions', 'importBatches', 'userSettings',
  ],
} as const satisfies Record<string, readonly EntityKey[]>;

export type MutationName = keyof typeof INVALIDATES;

/** Marks the mutation's entities stale and refetches them, inactive ones too (the next screen opens fresh). */
export function invalidateFor(queryClient: QueryClient, uid: string, name: MutationName): Promise<void> {
  const keys: readonly EntityKey[] = INVALIDATES[name];
  return Promise.all(
    keys.map((k) => queryClient.invalidateQueries({ queryKey: QUERY_KEYS[k](uid), refetchType: 'all' })),
  ).then(() => undefined);
}

/** Mutation options with the declared invalidation; used by every mutation hook in hooks/data. */
export function withInvalidation<TVars, TResult>(
  queryClient: QueryClient,
  uid: string | null,
  name: MutationName,
  run: (uid: string, vars: TVars) => Promise<TResult>,
) {
  return {
    mutationKey: [name],
    mutationFn: (vars: TVars) => {
      if (!uid) return Promise.reject(new Error('Not signed in'));
      return run(uid, vars);
    },
    onSuccess: () => (uid ? invalidateFor(queryClient, uid, name) : undefined),
  };
}
