'use client';

import { useMemo } from 'react';
import type { Currency } from '@/core/models';
import { useRates } from '@/lib/rates';
import { buildFinanceData, type FinanceData } from '@/modules/finance';
import {
  useAccountsQuery,
  useBudgetsQuery,
  useCategoriesQuery,
  useScheduledQuery,
  useTransactionsQuery,
  useUserSettingsQuery,
  useWishlistItemsQuery,
  useWishlistsQuery,
} from './queries';

/**
 * Everything modules/finance needs, from the query hooks, built once per data change.
 * `data` is null until the first load (budgets, scheduled payments and settings included, so badges and the
 * base currency never flash); `base` is the user's base currency. `error`: a core query failed; `retry` reloads.
 */
export function useFinanceData(): { data: FinanceData | null; base: Currency; loading: boolean; error: boolean; retry: () => void } {
  const accounts = useAccountsQuery();
  const transactions = useTransactionsQuery();
  const categories = useCategoriesQuery();
  const budgets = useBudgetsQuery();
  const scheduled = useScheduledQuery();
  // Confirmed wishes are taken off Available (TNX-136); a handful of documents.
  const wishes = useWishlistItemsQuery();
  // Only wishes of existing lists count, as on the Wishlists screen.
  const wishlists = useWishlistsQuery();
  const settings = useUserSettingsQuery();
  const rates = useRates();
  const base: Currency = settings.data?.baseCurrency ?? 'USD';

  // Optional queries count as loaded once settled (an error there leaves them empty, not loading forever).
  const ready =
    !!accounts.data && !!transactions.data && !!categories.data && !budgets.isPending && !scheduled.isPending && !wishes.isPending && !wishlists.isPending && !settings.isPending;
  const failed = [accounts, transactions, categories].find((q) => q.isError);
  const data = useMemo(
    () =>
      ready
        ? buildFinanceData({
            accounts: accounts.data!,
            transactions: transactions.data!,
            categories: categories.data!,
            budgets: budgets.data ?? [],
            scheduled: scheduled.data ?? [],
            wishlistItems: wishes.data ?? [],
            // A failed lists read counts every wish rather than none.
            wishlists: wishlists.data,
            rates,
            baseCurrency: base,
          })
        : null,
    [ready, accounts.data, transactions.data, categories.data, budgets.data, scheduled.data, wishes.data, wishlists.data, rates, base],
  );
  return {
    data,
    base,
    loading: !ready && !failed,
    error: !!failed && !ready,
    retry: () => [accounts, transactions, categories].forEach((q) => q.isError && q.refetch()),
  };
}
