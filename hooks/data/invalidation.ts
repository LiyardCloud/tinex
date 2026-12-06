import type { QueryClient } from '@tanstack/react-query';
import { type EntityKey, QUERY_KEYS } from '@/app/_providers/queryKeys';
import type { Transaction } from '@/core/models';
import { applyTxChange, type TxChange } from './tx-cache';

/**
 * What each mutation makes stale. Declared once, explicitly: a mutation that changes money elsewhere names every
 * entity it touches (a transaction moves an account balance; a category merge rewrites transactions, scheduled
 * payments, budgets and wishlist items), so every screen shows fresh data without a reload.
 *
 * Single transaction and transfer writes do not list 'transactions': they patch the cached list instead
 * (PATCHES_TRANSACTIONS, hooks/data/tx-cache.ts), because reading every transaction again after each save burnt the
 * Firestore read quota (TNX-120). Bulk writes (imports, merges, account deletes, Danger zone) still read it again.
 */
export const INVALIDATES = {
  createTransaction: ['accounts'],
  updateTransaction: ['accounts'],
  /** Also drops its importedTransactions record (the row can be imported again). */
  deleteTransaction: ['accounts', 'importedTransactions'],
  createTransfer: ['accounts'],
  updateTransfer: ['accounts'],
  deleteTransfer: ['accounts', 'importedTransactions'],
  /** Undo of a delete: the same documents created again. */
  restoreTransactions: ['accounts'],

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

  /** Personal API tokens on the Tinex server (Settings). */
  createApiToken: ['apiTokens'],
  revokeApiToken: ['apiTokens'],
  /** Apps connected through OAuth (Settings · Connected apps, the /connect consent screen). */
  disconnectApp: ['connectedApps'],
  answerConsent: ['connectedApps'],
  /**
   * Bank notifications (TNX-132): a rule saved or an account picked adds the waiting notifications as transactions
   * on the server; they are merged into the cached list from the changes (no full read), balances read again.
   */
  setBankRule: ['bankRules', 'bankPending', 'accounts'],
  deleteBankRule: ['bankRules'],
  /** Web push test (Settings · Notifications, TNX-128): changes no data. */
  sendTestPush: [],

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

/** Mutations that patch the cached transactions list instead of reading it again. */
export const PATCHES_TRANSACTIONS = [
  'createTransaction', 'updateTransaction', 'deleteTransaction',
  'createTransfer', 'updateTransfer', 'deleteTransfer', 'restoreTransactions',
] as const satisfies readonly MutationName[];

/**
 * Marks the mutation's entities stale and refetches them, inactive ones too (the next screen opens fresh).
 * Import hashes are only marked stale: they are read fresh whenever a statement is opened (useImportedHashes), and
 * reading every bank's hashes again after a delete costs one read per imported row.
 */
export function invalidateFor(queryClient: QueryClient, uid: string, name: MutationName): Promise<void> {
  const keys: readonly EntityKey[] = INVALIDATES[name];
  return Promise.all(
    keys.map((k) =>
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS[k](uid), refetchType: k === 'importedTransactions' ? 'none' : 'all' }),
    ),
  ).then(() => undefined);
}

/** How a write changed the cached transactions (null: unknown, read the list again). */
export type TxPatch<TVars, TResult> = (cached: readonly Transaction[], result: TResult, vars: TVars, now: Date) => TxChange | null;

/**
 * Applies a write to the cached transactions list. Reads the list again instead when the patch cannot tell (null),
 * when there is no list yet, or when a read is running: that read may have started before the write and would
 * overwrite the patch with a list that lacks it.
 */
export function patchTransactions<TVars, TResult>(
  queryClient: QueryClient,
  uid: string,
  patch: TxPatch<TVars, TResult>,
  result: TResult,
  vars: TVars,
): Promise<void> {
  const key = QUERY_KEYS.transactions(uid);
  const readAgain = () => queryClient.invalidateQueries({ queryKey: key, refetchType: 'all' });
  const cached = queryClient.getQueryData<Transaction[]>(key);
  if (!cached || queryClient.isFetching({ queryKey: key }) > 0) return readAgain();
  const change = patch(cached, result, vars, new Date());
  if (!change) return readAgain();
  // Keep the time of the last read: the 30-minute window counts from it, so changes from another device still
  // arrive on time while this device keeps writing.
  const readAt = queryClient.getQueryState(key)?.dataUpdatedAt;
  queryClient.setQueryData<Transaction[]>(key, applyTxChange(cached, change), { updatedAt: readAt });
  return Promise.resolve();
}

/**
 * Mutation options with the declared invalidation; used by every mutation hook in hooks/data. `patch` (required
 * for PATCHES_TRANSACTIONS) updates the cached transactions list from the result.
 */
export function withInvalidation<TVars, TResult>(
  queryClient: QueryClient,
  uid: string | null,
  name: MutationName,
  run: (uid: string, vars: TVars) => Promise<TResult>,
  patch?: TxPatch<TVars, TResult>,
) {
  return {
    mutationKey: [name],
    mutationFn: (vars: TVars) => {
      if (!uid) return Promise.reject(new Error('Not signed in'));
      return run(uid, vars);
    },
    onSuccess: async (result: TResult, vars: TVars) => {
      if (!uid) return;
      await Promise.all([patch ? patchTransactions(queryClient, uid, patch, result, vars) : undefined, invalidateFor(queryClient, uid, name)]);
    },
    // A patched write that failed half-way (a transfer with one leg saved) leaves an unknown state: read both again.
    onError: () => {
      if (!uid || !patch) return;
      for (const key of [QUERY_KEYS.transactions(uid), QUERY_KEYS.accounts(uid)]) {
        void queryClient.invalidateQueries({ queryKey: key, refetchType: 'all' });
      }
    },
  };
}
