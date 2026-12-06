'use client';

/**
 * Mutation hooks: every write goes through one of these, and each invalidates the entities declared in
 * INVALIDATES (hooks/data/invalidation.ts). Repositories are imported here and in queries.ts only.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import type {
  Account,
  AccountConversionPlan,
  CreateAccountInput,
  CreateBudgetInput,
  CreateCategoryInput,
  CreateScheduledTransactionInput,
  CreateTagInput,
  CreateTransactionInput,
  CreateWishlistInput,
  CreateWishlistItemInput,
  Currency,
  RestorableBackup,
  UpdateAccountInput,
  UpdateBudgetInput,
  UpdateCategoryInput,
  UpdateScheduledTransactionInput,
  UpdateTagInput,
  UpdateTransactionInput,
  UpdateUserSettingsInput,
  UpdateWishlistInput,
  UserSettings,
  UpdateWishlistItemInput,
} from '@/core/models';
import { accountRepository } from '@/core/repositories/AccountRepository';
import { backupRepository } from '@/core/repositories/BackupRepository';
import { budgetRepository } from '@/core/repositories/BudgetRepository';
import { categoryMergeRepository } from '@/core/repositories/CategoryMergeRepository';
import { categoryRepository } from '@/core/repositories/CategoryRepository';
import { importBatchRepository, type ImportStatementInput } from '@/core/repositories/ImportBatchRepository';
import { scheduledTransactionRepository } from '@/core/repositories/ScheduledTransactionRepository';
import { tagRepository } from '@/core/repositories/TagRepository';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import { userSettingsRepository } from '@/core/repositories/UserSettingsRepository';
import { wishlistItemRepository } from '@/core/repositories/WishlistItemRepository';
import { wishlistRepository } from '@/core/repositories/WishlistRepository';
import { type TransferChanges, type TransferInput, type TransferView, transferPairCreate, transferPairUpdate } from '@/modules/finance';
import { fetchExchangeRates } from '@/shared/services/currencyService';
import { type MutationName, type TxPatch, withInvalidation } from './invalidation';
import { useUid } from './queries';
import { type TxChange, txFromCreate, updatesChange } from './tx-cache';

function useWrite<TVars, TResult>(name: MutationName, run: (uid: string, vars: TVars) => Promise<TResult>, patch?: TxPatch<TVars, TResult>) {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(withInvalidation(queryClient, uid || null, name, run, patch));
}

/* ---------- transactions and transfers ---------- */
// Each one patches the cached transactions list (hooks/data/tx-cache.ts) instead of reading every transaction again.

type NewTx = { input: CreateTransactionInput; currency: Currency };
const created = (uid: string, items: NewTx[], ids: string[], now: Date): TxChange => ({
  put: items.map((it, i) => txFromCreate(ids[i], uid, it.input, it.currency, now)),
});

export function useCreateTransaction() {
  const uid = useUid();
  return useWrite(
    'createTransaction',
    (id, v: NewTx) => transactionRepository.create(id, v.input, v.currency),
    (_list, txId, v, now) => created(uid, [v], [txId], now),
  );
}

export const useUpdateTransaction = () =>
  useWrite(
    'updateTransaction',
    (_uid, input: UpdateTransactionInput) => transactionRepository.update(input),
    (list, _r, input, now) => updatesChange(list, [input], now),
  );

export const useDeleteTransaction = () =>
  useWrite('deleteTransaction', (_uid, id: string) => transactionRepository.delete(id), (_list, _r, id) => ({ remove: [id] }));

/** A transfer is saved as a Transfer Out / Transfer In pair; Transfer Out keeps the market rate of this moment. */
export function useCreateTransfer() {
  const uid = useUid();
  return useWrite(
    'createTransfer',
    async (id, v: { transfer: TransferInput; outCategoryId: string; inCategoryId: string }) => {
      const rates = await fetchExchangeRates();
      const pair = transferPairCreate(v.transfer, { pairId: crypto.randomUUID(), outCategoryId: v.outCategoryId, inCategoryId: v.inCategoryId }, rates);
      const { currency: outCurrency, ...out } = pair.out;
      const { currency: inCurrency, ...inLeg } = pair.in;
      const legs: NewTx[] = [
        { input: out, currency: outCurrency },
        { input: inLeg, currency: inCurrency },
      ];
      const ids = [await transactionRepository.create(id, out, outCurrency), await transactionRepository.create(id, inLeg, inCurrency)];
      return { legs, ids };
    },
    (_list, r, _v, now) => created(uid, r.legs, r.ids, now),
  );
}

/** Edits both legs together: amount, account, date and fee stay in step. */
export const useUpdateTransfer = () =>
  useWrite(
    'updateTransfer',
    async (_uid, v: { transfer: TransferView; changes: TransferChanges; accounts: Account[] }) => {
      const rates = await fetchExchangeRates();
      const legs = transferPairUpdate(v.transfer, v.changes, v.accounts, rates);
      await transactionRepository.update(legs.out);
      await transactionRepository.update(legs.in);
      return [legs.out, legs.in];
    },
    (list, legs, _v, now) => updatesChange(list, legs, now),
  );

/** Undo of a delete: creates the removed documents again (same fields and date), one after another. */
export function useRestoreTransactions() {
  const uid = useUid();
  return useWrite(
    'restoreTransactions',
    async (id, items: NewTx[]) => {
      const ids: string[] = [];
      for (const it of items) ids.push(await transactionRepository.create(id, it.input, it.currency));
      return ids;
    },
    (_list, ids, items, now) => created(uid, items, ids, now),
  );
}

export const useDeleteTransfer = () =>
  useWrite(
    'deleteTransfer',
    async (_uid, transfer: TransferView) => {
      if (transfer.out) await transactionRepository.delete(transfer.out.id);
      if (transfer.in) await transactionRepository.delete(transfer.in.id);
    },
    (_list, _r, transfer) => ({ remove: [transfer.out?.id, transfer.in?.id].filter((x): x is string => !!x) }),
  );

/* ---------- accounts ---------- */

export const useCreateAccount = () => useWrite('createAccount', (uid, input: CreateAccountInput) => accountRepository.create(uid, input));
export const useUpdateAccount = () => useWrite('updateAccount', (_uid, input: UpdateAccountInput) => accountRepository.update(input));
export const useSetDefaultAccount = () => useWrite('setDefaultAccount', (uid, accountId: string) => accountRepository.setDefault(uid, accountId));
/** Removes the account with all its history (A1); see AccountRepository.delete. */
export const useDeleteAccount = () => useWrite('deleteAccount', (_uid, id: string) => accountRepository.delete(id));
/** Account with history to another currency (ST1): plan from `accountConversion`, plus the other edited fields. */
export const useConvertAccount = () =>
  useWrite('convertAccount', (_uid, v: { plan: AccountConversionPlan; fields: Omit<UpdateAccountInput, 'id' | 'currency' | 'balance'> }) =>
    accountRepository.applyConversion(v.plan, v.fields),
  );

/* ---------- categories and tags ---------- */

export const useCreateCategory = () => useWrite('createCategory', (uid, input: CreateCategoryInput) => categoryRepository.create(uid, input));
export const useUpdateCategory = () => useWrite('updateCategory', (_uid, input: UpdateCategoryInput) => categoryRepository.update(input));
export const useDeleteCategory = () => useWrite('deleteCategory', (_uid, id: string) => categoryRepository.delete(id));

/**
 * «Merge X into…» (C1): moves the category's transactions, scheduled payments, wishlist items, presets and budget
 * (dropped when the target already has one) to `into`, then deletes it. See CategoryMergeRepository.mergeInto.
 */
export const useMergeCategory = () =>
  useWrite('mergeCategories', (uid, v: { from: string; into: string }) => categoryMergeRepository.mergeInto(uid, v.from, v.into));

export const useCreateTag = () => useWrite('createTag', (uid, input: CreateTagInput) => tagRepository.create(uid, input));
export const useUpdateTag = () => useWrite('updateTag', (_uid, input: UpdateTagInput) => tagRepository.update(input));
export const useDeleteTag = () => useWrite('deleteTag', (_uid, id: string) => tagRepository.delete(id));

/* ---------- budgets and scheduled ---------- */

export const useCreateBudget = () =>
  useWrite('createBudget', (uid, v: { input: CreateBudgetInput; currency: Currency }) => budgetRepository.create(uid, v.input, v.currency));
export const useUpdateBudget = () => useWrite('updateBudget', (_uid, input: UpdateBudgetInput) => budgetRepository.update(input));
export const useDeleteBudget = () => useWrite('deleteBudget', (_uid, id: string) => budgetRepository.delete(id));

export const useCreateScheduled = () =>
  useWrite('createScheduled', (uid, v: { input: CreateScheduledTransactionInput; currency: Currency }) =>
    scheduledTransactionRepository.create(uid, v.input, v.currency),
  );
export const useUpdateScheduled = () => useWrite('updateScheduled', (_uid, input: UpdateScheduledTransactionInput) => scheduledTransactionRepository.update(input));
export const useDeleteScheduled = () => useWrite('deleteScheduled', (_uid, id: string) => scheduledTransactionRepository.delete(id));

/* ---------- wishlists ---------- */

export const useCreateWishlist = () => useWrite('createWishlist', (uid, input: CreateWishlistInput) => wishlistRepository.create(uid, input));
export const useUpdateWishlist = () =>
  useWrite('updateWishlist', (_uid, v: { id: string; input: UpdateWishlistInput }) => wishlistRepository.update(v.id, v.input));
export const useDeleteWishlist = () =>
  useWrite('deleteWishlist', async (_uid, id: string) => {
    await wishlistItemRepository.deleteAllForWishlist(id);
    await wishlistRepository.delete(id);
  });
export const useCreateWishlistItem = () =>
  useWrite('createWishlistItem', (uid, v: { wishlistId: string; input: CreateWishlistItemInput }) => wishlistItemRepository.create(uid, v.wishlistId, v.input));
export const useUpdateWishlistItem = () =>
  useWrite('updateWishlistItem', (_uid, v: { id: string; input: UpdateWishlistItemInput }) => wishlistItemRepository.update(v.id, v.input));
export const useDeleteWishlistItem = () => useWrite('deleteWishlistItem', (_uid, id: string) => wishlistItemRepository.delete(id));

/* ---------- statement import ---------- */

/** Saves a reviewed statement as one import (IM1); resolves with the new import batch. */
export const useImportStatement = () => useWrite('importStatement', (uid, input: ImportStatementInput) => importBatchRepository.importStatement(uid, input));

/** Undo of a whole import: its transactions (balances restored), their hashes and the batch. Resolves with the number removed. */
export const useUndoImport = () => useWrite('undoImport', (uid, batchId: string) => importBatchRepository.undo(uid, batchId));

/* ---------- settings ---------- */

/**
 * Saves preferences (base currency, number format, seen version). Optimistic: the cached settings change at once,
 * so money is converted and formatted in the new currency together; a failed save puts the old settings back.
 */
export function useUpdateSettings() {
  const queryClient = useQueryClient();
  const uid = useUid();
  const base = withInvalidation(queryClient, uid || null, 'updateSettings', (id, input: UpdateUserSettingsInput) => userSettingsRepository.update(id, input));
  return useMutation({
    ...base,
    onMutate: async (input: UpdateUserSettingsInput) => {
      if (!uid) return { previous: undefined };
      const key = QUERY_KEYS.userSettings(uid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<UserSettings>(key);
      if (previous) {
        const { activeAnalyticsPresetId, ...rest } = input;
        queryClient.setQueryData<UserSettings>(key, {
          ...previous,
          ...rest,
          ...(activeAnalyticsPresetId !== undefined ? { activeAnalyticsPresetId: activeAnalyticsPresetId ?? undefined } : {}),
        });
      }
      return { previous };
    },
    onError: (_err: unknown, _input: UpdateUserSettingsInput, ctx: { previous: UserSettings | undefined } | undefined) => {
      if (uid && ctx?.previous) queryClient.setQueryData(QUERY_KEYS.userSettings(uid), ctx.previous);
    },
  });
}

/* ---------- settings: data and danger zone (ST1) ---------- */

/** Delete all transactions: transfers, import hashes and history too; balances go back to the start. Resolves with the count. */
export const useDeleteAllTransactions = () => useWrite<void, number>('deleteAllTransactions', (uid) => backupRepository.deleteAllTransactions(uid));

/** Delete all data: everything but settings; categories come back as the defaults. */
export const useDeleteAllData = () => useWrite<void, void>('deleteAllData', (uid) => backupRepository.deleteAllData(uid));

/** Replaces all data with a checked backup (modules/settings `readBackup`). */
export const useRestoreBackup = () => useWrite('restoreBackup', (uid, backup: RestorableBackup) => backupRepository.restore(uid, backup));
