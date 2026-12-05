'use client';

import { createContext, useCallback, useContext, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthProvider';
import { setPrefs, usePrefs } from '@/lib/prefs';
import { QUERY_KEYS } from './queryKeys';
import {
  useAccountsQuery,
  useCategoriesQuery,
  useScheduledQuery,
  useTagsQuery,
  useTransactionsQuery,
  useUserSettingsQuery,
} from '@/hooks/data/queries';
import { Transaction, Account, Category, Tag, UserSettings, ScheduledTransaction } from '@/core/models';

interface AppDataContextValue {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  userSettings: UserSettings | null;
  scheduledTransactions: ScheduledTransaction[];
  dataLoading: boolean;
  refresh: () => Promise<void>;
  refreshTransactions: () => Promise<void>;
  refreshAccounts: () => Promise<void>;
  refreshCategories: () => Promise<void>;
  refreshTags: () => Promise<void>;
  refreshUserSettings: () => Promise<void>;
  refreshScheduledTransactions: () => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue>(null!);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid ?? null;

  // Legacy context for not-yet-ported screens: the same queries as hooks/data, so both stay in sync.
  const { data: transactions = [], isLoading: txLoading } = useTransactionsQuery();
  const { data: accounts = [], isLoading: accLoading } = useAccountsQuery();
  const { data: categories = [], isLoading: catLoading } = useCategoriesQuery();
  const { data: tags = [], isLoading: tagLoading } = useTagsQuery();
  const { data: userSettings = null, isLoading: settingsLoading } = useUserSettingsQuery();

  // Money formatting reads the local prefs; the base currency the numbers are converted to is the user's
  // setting. Keep them one currency until Settings moves it (prefs default UAH, a new account's setting USD).
  const prefsBase = usePrefs().baseCurrency;
  const settingsBase = userSettings?.baseCurrency;
  useEffect(() => {
    if (settingsBase && settingsBase !== prefsBase) setPrefs({ baseCurrency: settingsBase });
  }, [settingsBase, prefsBase]);
  const { data: scheduledTransactions = [], isLoading: schedLoading } = useScheduledQuery();

  // True only on first load (no cached data yet); false instantly when cache is warm
  const dataLoading = !!uid && (txLoading || accLoading || catLoading || tagLoading || settingsLoading || schedLoading);

  const refreshTransactions = useCallback(async () => {
    if (!uid) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.transactions(uid), refetchType: 'all' }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.accounts(uid), refetchType: 'all' }),
    ]);
  }, [queryClient, uid]);

  const refreshAccounts = useCallback(async () => {
    if (!uid) return;
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.accounts(uid), refetchType: 'all' });
  }, [queryClient, uid]);

  const refreshCategories = useCallback(async () => {
    if (!uid) return;
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories(uid) });
  }, [queryClient, uid]);

  const refreshTags = useCallback(async () => {
    if (!uid) return;
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tags(uid) });
  }, [queryClient, uid]);

  const refreshUserSettings = useCallback(async () => {
    if (!uid) return;
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.userSettings(uid) });
  }, [queryClient, uid]);

  const refreshScheduledTransactions = useCallback(async () => {
    if (!uid) return;
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.scheduledTransactions(uid), refetchType: 'all' });
  }, [queryClient, uid]);

  const refresh = useCallback(async () => {
    if (!uid) return;
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all(uid) });
  }, [queryClient, uid]);

  return (
    <AppDataContext.Provider
      value={{
        transactions,
        accounts,
        categories,
        tags,
        userSettings,
        scheduledTransactions,
        dataLoading,
        refresh,
        refreshTransactions,
        refreshAccounts,
        refreshCategories,
        refreshTags,
        refreshUserSettings,
        refreshScheduledTransactions,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export const useAppData = () => useContext(AppDataContext);
