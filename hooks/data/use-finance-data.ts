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
} from './queries';

/**
 * Everything modules/finance needs, from the query hooks, built once per data change.
 * `data` is null until the first load; `base` is the user's base currency.
 */
export function useFinanceData(): { data: FinanceData | null; base: Currency; loading: boolean } {
  const accounts = useAccountsQuery();
  const transactions = useTransactionsQuery();
  const categories = useCategoriesQuery();
  const budgets = useBudgetsQuery();
  const scheduled = useScheduledQuery();
  const settings = useUserSettingsQuery();
  const rates = useRates();
  const base: Currency = settings.data?.baseCurrency ?? 'USD';

  const ready = !!accounts.data && !!transactions.data && !!categories.data;
  const data = useMemo(
    () =>
      ready
        ? buildFinanceData({
            accounts: accounts.data!,
            transactions: transactions.data!,
            categories: categories.data!,
            budgets: budgets.data ?? [],
            scheduled: scheduled.data ?? [],
            rates,
            baseCurrency: base,
          })
        : null,
    [ready, accounts.data, transactions.data, categories.data, budgets.data, scheduled.data, rates, base],
  );
  return { data, base, loading: !ready };
}
