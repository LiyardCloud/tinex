'use client';

import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthProvider';
import { setPrefs, usePrefs } from '@/lib/prefs';
import { QUERY_KEYS } from './queryKeys';
import {
  useAccountsQuery,
  useCategoriesQuery,
  useScheduledQuery,
  useTransactionsQuery,
  useUserSettingsQuery,
} from '@/hooks/data/queries';
import { useTransactionsSync } from '@/hooks/data/use-transactions-sync';
import { Transaction, Account, Category, UserSettings, ScheduledTransaction } from '@/core/models';

interface AppDataContextValue {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  userSettings: UserSettings | null;
  scheduledTransactions: ScheduledTransaction[];
  dataLoading: boolean;
  refresh: () => Promise<void>;
  refreshTransactions: () => Promise<void>;
  refreshAccounts: () => Promise<void>;
  refreshCategories: () => Promise<void>;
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
  const { data: userSettings = null, isLoading: settingsLoading } = useUserSettingsQuery();
  // Changes from other devices: merged into the cached list by a cheap check (TNX-121).
  useTransactionsSync();

  // Money formatting reads the local prefs; base currency and number format are the user's settings (Settings,
  // TNX-97), so they follow the account across devices and sign-ins. Copy them into the prefs whenever they differ;
  // Settings saves through useUpdateSettings, which updates the cached settings first.
  const prefs = usePrefs();
  const settingsBase = userSettings?.baseCurrency;
  const settingsLocale = userSettings?.numberFormat;
  const settingsDateFormat = userSettings?.dateFormat;
  useEffect(() => {
    if (settingsBase && settingsBase !== prefs.baseCurrency) setPrefs({ baseCurrency: settingsBase });
  }, [settingsBase, prefs.baseCurrency]);
  useEffect(() => {
    if (settingsLocale && settingsLocale !== prefs.locale) setPrefs({ locale: settingsLocale });
  }, [settingsLocale, prefs.locale]);
  useEffect(() => {
    if (settingsDateFormat && settingsDateFormat !== prefs.dateFormat) setPrefs({ dateFormat: settingsDateFormat });
  }, [settingsDateFormat, prefs.dateFormat]);
  const { data: allScheduled, isLoading: schedLoading } = useScheduledQuery();
  // The query also returns ended (inactive) payments for v2 «Ended»; legacy screens keep seeing active ones only.
  const scheduledTransactions = useMemo(() => (allScheduled ?? []).filter((s) => s.isActive), [allScheduled]);

  // True only on first load (no cached data yet); false instantly when cache is warm
  const dataLoading = !!uid && (txLoading || accLoading || catLoading || settingsLoading || schedLoading);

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
        userSettings,
        scheduledTransactions,
        dataLoading,
        refresh,
        refreshTransactions,
        refreshAccounts,
        refreshCategories,
        refreshUserSettings,
        refreshScheduledTransactions,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export const useAppData = () => useContext(AppDataContext);
