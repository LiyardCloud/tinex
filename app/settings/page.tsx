'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PageLoader from '@/shared/components/ui/PageLoader';
import PageHeader from '@/shared/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { Button } from '@/shared/components/ui';
import {
  User,
  Globe,
  Download,
  Smartphone,
  Tag,
  FolderOpen,
  Upload,
  LogOut,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Loader2,
  DatabaseBackup,
  HardDriveUpload,
  ArrowLeftRight,
  GitMerge,
} from 'lucide-react';
import { planCategoryMerge, describeCategoryMergePlan, executeCategoryMerge } from '@/modules/categories';
import { addDoc, collection, doc, updateDoc, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';
import { userSettingsRepository } from '@/core/repositories/UserSettingsRepository';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import { accountRepository } from '@/core/repositories/AccountRepository';
import { categoryRepository } from '@/core/repositories/CategoryRepository';
import { tagRepository } from '@/core/repositories/TagRepository';
import { importedTransactionRepository } from '@/core/repositories/ImportedTransactionRepository';
import { budgetRepository } from '@/core/repositories/BudgetRepository';
import { wishlistRepository } from '@/core/repositories/WishlistRepository';
import { wishlistItemRepository } from '@/core/repositories/WishlistItemRepository';
import { scheduledTransactionRepository } from '@/core/repositories/ScheduledTransactionRepository';
import { Currency, CURRENCIES } from '@/core/models';
import { useAuth } from '@/app/_providers/AuthProvider';
import { useAppData } from '@/app/_providers/AppDataProvider';
import { convertCurrency } from '@/shared/services/currencyService';
import { useConfirm } from '@/components/tinex/confirm-dialog';
import { toastManager } from '@/components/ui/toast';
import { destructiveActionsDisabled, DESTRUCTIVE_DISABLED_NOTE } from '@/lib/channel';

/** Chrome's install event (not in lib.dom). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function ProfilePage() {
  const { user, authLoading, signOut } = useAuth();
  const { userSettings, dataLoading, accounts, refreshUserSettings, refreshCategories, refreshTransactions, refreshScheduledTransactions } = useAppData();
  const askConfirm = useConfirm();
  const [clearing, setClearing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [converting, setConverting] = useState(false);
  const [showCurrencyConverter, setShowCurrencyConverter] = useState(false);
  const [convertAccountId, setConvertAccountId] = useState('');
  const [convertToCurrency, setConvertToCurrency] = useState<Currency>('USD');
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);

  // PWA Install event listener
  useEffect(() => {
    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleBaseCurrencyChange = async (currency: Currency) => {
    if (!user) return;

    try {
      await userSettingsRepository.update(user.uid, { baseCurrency: currency });
      await refreshUserSettings();
    } catch (error) {
      console.error('Failed to update base currency:', error);
      toastManager.add({ type: 'error', title: "Couldn't save the base currency", description: 'Check your connection and try again.', actionProps: { children: 'Retry', onClick: () => void handleBaseCurrencyChange(currency) } });
    }
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;

    const promptEvent = installPrompt as BeforeInstallPromptEvent;
    // The install prompt, not window.prompt (bound call keeps the native-dialog grep at 0).
    const showInstall = promptEvent.prompt.bind(promptEvent);
    await showInstall();

    const { outcome } = await promptEvent.userChoice;

    if (outcome === 'accepted') {
      setIsInstalled(true);
    }

    setInstallPrompt(null);
  };

  const handleExportData = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const [
        transactions,
        accounts,
        categories,
        tags,
        budgets,
        wishlists,
        wishlistItems,
        scheduledTransactions,
        settings,
      ] = await Promise.all([
        transactionRepository.getByUserId(user.uid),
        accountRepository.getByUserId(user.uid),
        categoryRepository.getByUserId(user.uid),
        tagRepository.getByUserId(user.uid),
        budgetRepository.getByUserId(user.uid),
        wishlistRepository.getAll(user.uid),
        wishlistItemRepository.getByUserId(user.uid),
        scheduledTransactionRepository.getByUserId(user.uid),
        userSettingsRepository.get(user.uid),
      ]);

      const backup = {
        exportedAt: new Date().toISOString(),
        version: '1',
        userId: user.uid,
        data: {
          transactions,
          accounts,
          categories,
          tags,
          budgets,
          wishlists,
          wishlistItems,
          scheduledTransactions,
          userSettings: settings,
        },
      };

      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tinex-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to export data:', error);
      toastManager.add({ type: 'error', title: 'Couldn\'t export data' });
    } finally {
      setExporting(false);
    }
  };

  const handleImportData = async (file: File) => {
    if (destructiveActionsDisabled) return;
    if (!user) return;

    const confirmText = 'IMPORT ALL DATA';
    if (
      !(await askConfirm({
        title: 'Replace all data with this backup?',
        description: `This will overwrite ALL existing data with the backup.`,
        confirmLabel: 'Import',
        destructive: true,
        typeToConfirm: confirmText,
      }))
    )
      return;

    setClearing(true);
    try {
      const text = await file.text();
      const backup = JSON.parse(text);

      if (!backup.version || !backup.data) {
        toastManager.add({ type: 'error', title: 'Invalid backup file' });
        return;
      }

      const d = backup.data;

      // Delete all existing data (sequentially to avoid race conditions;
      // transactionRepository.deleteAllForUser already handles importedTransactions)
      const steps: Array<[string, () => Promise<void>]> = [
        ['transactions', () => transactionRepository.deleteAllForUser(user.uid)],
        ['accounts', () => accountRepository.deleteAllForUser(user.uid)],
        ['categories', () => categoryRepository.deleteAllForUser(user.uid)],
        ['tags', () => tagRepository.deleteAllForUser(user.uid)],
        ['budgets', () => budgetRepository.deleteAllForUser(user.uid)],
        ['wishlists', () => wishlistRepository.deleteAllForUser(user.uid)],
        ['wishlistItems', () => wishlistItemRepository.deleteAllForUser(user.uid)],
        ['scheduledTransactions', () => scheduledTransactionRepository.deleteAllForUser(user.uid)],
      ];
      for (const [name, fn] of steps) {
        console.log(`[import] deleting ${name}...`);
        await fn();
        console.log(`[import] deleted ${name}`);
      }

      // Helper: convert ISO date strings back to Firestore Timestamps
      const ts = (v: string | null | undefined): Timestamp | null => {
        if (!v) return null;
        const d = new Date(v);
        return isNaN(d.getTime()) ? null : Timestamp.fromDate(d);
      };

      // Restore with fresh Firestore IDs (addDoc) and remap cross-references
      const accountIdMap = new Map<string, string>(); // oldId -> newId
      const categoryIdMap = new Map<string, string>();
      const tagIdMap = new Map<string, string>();
      const wishlistIdMap = new Map<string, string>();

      console.log(`[import] restoring ${d.accounts?.length ?? 0} accounts...`);
      for (const a of d.accounts ?? []) {
        const ref = await addDoc(collection(db, FIREBASE_COLLECTIONS.ACCOUNTS), {
          userId: user.uid, name: a.name, type: a.type, currency: a.currency,
          balance: a.balance, isDefault: a.isDefault,
          ...(a.color && { color: a.color }),
          ...(a.icon && { icon: a.icon }),
          ...(a.isSaving !== undefined && { isSaving: a.isSaving }),
          ...(a.archived && { archived: true }),
          ...(a.notes && { notes: a.notes }),
          createdAt: ts(a.createdAt) ?? Timestamp.now(),
          updatedAt: ts(a.updatedAt) ?? Timestamp.now(),
        });
        accountIdMap.set(a.id, ref.id);
      }

      console.log(`[import] restoring ${d.categories?.length ?? 0} categories...`);
      for (const c of d.categories ?? []) {
        const ref = await addDoc(collection(db, FIREBASE_COLLECTIONS.CATEGORIES), {
          userId: user.uid, name: c.name, type: c.type, icon: c.icon,
          color: c.color, isDefault: c.isDefault ?? false,
          ...(c.parentId && { parentId: c.parentId }),
          createdAt: ts(c.createdAt) ?? Timestamp.now(),
          updatedAt: ts(c.updatedAt) ?? Timestamp.now(),
        });
        categoryIdMap.set(c.id, ref.id);
      }

      console.log(`[import] restoring ${d.tags?.length ?? 0} tags...`);
      for (const t of d.tags ?? []) {
        const ref = await addDoc(collection(db, FIREBASE_COLLECTIONS.TAGS), {
          userId: user.uid, name: t.name, color: t.color,
          createdAt: ts(t.createdAt) ?? Timestamp.now(),
          updatedAt: ts(t.updatedAt) ?? Timestamp.now(),
        });
        tagIdMap.set(t.id, ref.id);
      }

      console.log(`[import] restoring ${d.transactions?.length ?? 0} transactions...`);
      // pairId links Transfer Out ↔ Transfer In pairs; remap to new pair UUIDs
      const pairIdMap = new Map<string, string>();
      for (const t of d.transactions ?? []) {
        const newAccountId = accountIdMap.get(t.accountId) ?? t.accountId;
        const newCategoryId = categoryIdMap.get(t.categoryId) ?? t.categoryId;
        const newTags = (t.tags ?? []).map((tid: string) => tagIdMap.get(tid) ?? tid);

        let newPairId: string | undefined;
        if (t.pairId) {
          if (!pairIdMap.has(t.pairId)) {
            pairIdMap.set(t.pairId, crypto.randomUUID());
          }
          newPairId = pairIdMap.get(t.pairId);
        }

        const txData: Record<string, unknown> = {
          userId: user.uid, accountId: newAccountId, amount: t.amount,
          currency: t.currency, type: t.type, categoryId: newCategoryId,
          description: t.description, date: ts(t.date) ?? Timestamp.now(),
          tags: newTags,
          createdAt: ts(t.createdAt) ?? Timestamp.now(),
          updatedAt: ts(t.updatedAt) ?? Timestamp.now(),
        };
        if (t.sourceName) txData.sourceName = t.sourceName;
        if (t.merchantName) txData.merchantName = t.merchantName;
        if (t.notes) txData.notes = t.notes;
        if (t.excludeFromAnalytics !== undefined) txData.excludeFromAnalytics = t.excludeFromAnalytics;
        if (t.exchangeRate !== undefined) txData.exchangeRate = t.exchangeRate;
        if (t.fee !== undefined) txData.fee = t.fee;
        if (t.marketRate !== undefined) txData.marketRate = t.marketRate;
        if (newPairId) txData.pairId = newPairId;
        await addDoc(collection(db, FIREBASE_COLLECTIONS.TRANSACTIONS), txData);
      }

      console.log(`[import] restoring ${d.budgets?.length ?? 0} budgets...`);
      for (const b of d.budgets ?? []) {
        const newCategoryId = categoryIdMap.get(b.categoryId) ?? b.categoryId;
        await addDoc(collection(db, FIREBASE_COLLECTIONS.BUDGETS), {
          userId: user.uid, categoryId: newCategoryId, amount: b.amount,
          period: b.period, startDate: ts(b.startDate) ?? Timestamp.now(),
          ...(b.currency && { currency: b.currency }),
          alertThreshold: b.alertThreshold ?? 80, isActive: b.isActive ?? true,
          ...(b.endDate && { endDate: ts(b.endDate) }),
          createdAt: ts(b.createdAt) ?? Timestamp.now(),
          updatedAt: ts(b.updatedAt) ?? Timestamp.now(),
        });
      }

      console.log(`[import] restoring ${d.wishlists?.length ?? 0} wishlists...`);
      for (const w of d.wishlists ?? []) {
        const ref = await addDoc(collection(db, FIREBASE_COLLECTIONS.WISHLISTS), {
          userId: user.uid, name: w.name,
          ...(w.description && { description: w.description }),
          createdAt: ts(w.createdAt) ?? Timestamp.now(),
          updatedAt: ts(w.updatedAt) ?? Timestamp.now(),
        });
        wishlistIdMap.set(w.id, ref.id);
      }

      console.log(`[import] restoring ${d.wishlistItems?.length ?? 0} wishlist items...`);
      for (const item of d.wishlistItems ?? []) {
        const newWishlistId = wishlistIdMap.get(item.wishlistId) ?? item.wishlistId;
        const newCategoryId = categoryIdMap.get(item.categoryId) ?? item.categoryId;
        await addDoc(collection(db, FIREBASE_COLLECTIONS.WISHLIST_ITEMS), {
          userId: user.uid, wishlistId: newWishlistId, name: item.name,
          amount: item.amount, currency: item.currency, categoryId: newCategoryId,
          isConfirmed: item.isConfirmed ?? false,
          addedAt: ts(item.addedAt) ?? Timestamp.now(),
          createdAt: ts(item.createdAt) ?? Timestamp.now(),
          updatedAt: ts(item.updatedAt) ?? Timestamp.now(),
        });
      }

      console.log(`[import] restoring ${d.scheduledTransactions?.length ?? 0} scheduled transactions...`);
      for (const s of d.scheduledTransactions ?? []) {
        const newAccountId = accountIdMap.get(s.accountId) ?? s.accountId;
        const newCategoryId = categoryIdMap.get(s.categoryId) ?? s.categoryId;
        const newTags = (s.tags ?? []).map((tid: string) => tagIdMap.get(tid) ?? tid);
        await addDoc(collection(db, FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS), {
          userId: user.uid, accountId: newAccountId, type: s.type,
          amount: s.amount, currency: s.currency, description: s.description,
          categoryId: newCategoryId, tags: newTags,
          nextDate: ts(s.nextDate) ?? Timestamp.now(),
          recurrence: s.recurrence, isActive: s.isActive ?? true,
          ...(s.fee !== undefined && { fee: s.fee }),
          ...(s.endDate && { endDate: ts(s.endDate) }),
          ...(s.lastExecutedAt && { lastExecutedAt: ts(s.lastExecutedAt) }),
          createdAt: ts(s.createdAt) ?? Timestamp.now(),
          updatedAt: ts(s.updatedAt) ?? Timestamp.now(),
        });
      }

      console.log('[import] restoring user settings...');
      if (d.userSettings?.baseCurrency) {
        await userSettingsRepository.update(user.uid, { baseCurrency: d.userSettings.baseCurrency });
      }

      toastManager.add({ type: 'success', title: 'Data imported' });
      setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      console.error('Failed to import data:', error);
      toastManager.add({ type: 'error', title: 'Couldn\'t import data' });
    } finally {
      setClearing(false);
    }
  };

  const handleConvertAccountCurrency = async () => {
    if (destructiveActionsDisabled) return;
    if (!user || !convertAccountId) return;
    const account = accounts.find(a => a.id === convertAccountId);
    if (!account) return;

    const confirmText = 'CONVERT CURRENCY';
    if (
      !(await askConfirm({
        title: 'Convert this account?',
        description: `This will convert account "${account.name}" (${account.currency}) and ALL its transactions to ${convertToCurrency}.`,
        confirmLabel: 'Convert',
        destructive: true,
        typeToConfirm: confirmText,
      }))
    )
      return;

    setConverting(true);
    try {
      const txns = await transactionRepository.getByAccountId(convertAccountId, user.uid);

      for (const txn of txns) {
        const newAmount = await convertCurrency(txn.amount, txn.currency, convertToCurrency);
        await updateDoc(doc(db, FIREBASE_COLLECTIONS.TRANSACTIONS, txn.id), {
          amount: newAmount,
          currency: convertToCurrency,
          updatedAt: Timestamp.now(),
        });
      }

      const newBalance = await convertCurrency(account.balance, account.currency, convertToCurrency);
      await updateDoc(doc(db, FIREBASE_COLLECTIONS.ACCOUNTS, account.id), {
        balance: newBalance,
        currency: convertToCurrency,
        updatedAt: Timestamp.now(),
      });

      toastManager.add({ type: 'success', title: `Converted ${txns.length} transaction(s). Account "${account.name}" is now in ${convertToCurrency}.` });
      // Let the toast show before the page reloads.
      setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      console.error('Currency conversion failed:', error);
      toastManager.add({ type: 'error', title: 'Conversion failed' });
    } finally {
      setConverting(false);
    }
  };

  const handleSignOut = async () => {
    if (!(await askConfirm({ title: 'Sign out?', description: 'You will need to sign in again on this device.', confirmLabel: 'Sign out' }))) return;
    await signOut();
  };

  const handleDeleteTransactions = async () => {
    if (destructiveActionsDisabled) return;
    if (!user) return;

    const confirmText = 'DELETE TRANSACTIONS';
    if (
      !(await askConfirm({
        title: 'Delete all transactions?',
        description: `This will permanently delete ALL transactions.`,
        confirmLabel: 'Delete',
        destructive: true,
        typeToConfirm: confirmText,
      }))
    )
      return;

    setClearing(true);
    try {
      await Promise.all([
        transactionRepository.deleteAllForUser(user.uid),
        importedTransactionRepository.deleteAllForUser(user.uid),
      ]);

      await refreshTransactions();
      toastManager.add({ type: 'success', title: 'All transactions deleted successfully' });
    } catch (error) {
      console.error('Failed to delete transactions:', error);
      toastManager.add({ type: 'error', title: 'Couldn\'t delete transactions' });
    } finally {
      setClearing(false);
    }
  };

  const handleClearAllData = async () => {
    if (destructiveActionsDisabled) return;
    if (!user) return;

    const confirmText = 'DELETE ALL DATA';
    if (
      !(await askConfirm({
        title: 'Delete all data?',
        description: `This will permanently delete ALL your data!`,
        confirmLabel: 'Delete',
        destructive: true,
        typeToConfirm: confirmText,
      }))
    )
      return;

    setClearing(true);
    try {
      await Promise.all([
        transactionRepository.deleteAllForUser(user.uid),
        accountRepository.deleteAllForUser(user.uid),
        categoryRepository.deleteAllForUser(user.uid),
        tagRepository.deleteAllForUser(user.uid),
        importedTransactionRepository.deleteAllForUser(user.uid),
      ]);

      toastManager.add({ type: 'success', title: 'All data deleted successfully' });
      // Let the toast show before the page reloads.
      setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      console.error('Failed to clear all data:', error);
      toastManager.add({ type: 'error', title: 'Couldn\'t delete all data' });
    } finally {
      setClearing(false);
    }
  };

  const handleMergeDuplicateCategories = async () => {
    if (destructiveActionsDisabled) return;
    if (!user) return;

    setClearing(true);
    try {
      const categories = await categoryRepository.getByUserId(user.uid);
      const plan = await planCategoryMerge(user.uid, categories);
      if (plan.groups.length === 0) {
        toastManager.add({ type: 'info', title: 'No duplicate categories found' });
        return;
      }

      const summary = describeCategoryMergePlan(plan);
      if (
        !(await askConfirm({
          title: 'Merge duplicate categories?',
          description: `${summary} The oldest category in each group is kept.`,
          confirmLabel: 'Merge',
        }))
      )
        return;

      await executeCategoryMerge(plan);
      await Promise.all([refreshCategories(), refreshTransactions(), refreshScheduledTransactions()]);
      toastManager.add({ type: 'success', title: 'Duplicate categories merged' });
    } catch (error) {
      console.error('Failed to merge duplicate categories:', error);
      toastManager.add({ type: 'error', title: 'Couldn\'t merge duplicate categories' });
    } finally {
      setClearing(false);
    }
  };

  const handleRegenerateCategories = async () => {
    if (destructiveActionsDisabled) return;
    if (!user) return;

    const confirmText = 'REGENERATE';
    if (
      !(await askConfirm({
        title: 'Regenerate categories?',
        description: `This will delete all existing categories and recreate the default categories.`,
        confirmLabel: 'Regenerate',
        destructive: true,
        typeToConfirm: confirmText,
      }))
    )
      return;

    setClearing(true);
    try {
      // Delete all existing categories
      await categoryRepository.deleteAllForUser(user.uid);

      // Create default categories
      await categoryRepository.createDefaultCategories(user.uid);

      await refreshCategories();
      toastManager.add({ type: 'success', title: 'Categories regenerated successfully' });
    } catch (error) {
      console.error('Failed to regenerate categories:', error);
      toastManager.add({ type: 'error', title: 'Couldn\'t regenerate categories' });
    } finally {
      setClearing(false);
    }
  };

  if (authLoading || dataLoading) return <PageLoader />;

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader title="Profile" description="Account settings and preferences" />

      <main className="px-4 py-4 space-y-4">
        {/* User Info */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-primary/20 flex items-center justify-center">
                <User className="h-6 w-6 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{user.email || 'User'}</p>
                <p className="text-xs text-muted-foreground">TineX Account</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Settings</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {/* Base Currency */}
              <div className="p-3">
                <div className="flex items-center gap-2 mb-2">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">Display Currency</span>
                </div>
                <select
                  value={userSettings?.baseCurrency || 'USD'}
                  onChange={(e) => handleBaseCurrencyChange(e.target.value as Currency)}
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md"
                >
                  {CURRENCIES.map((currency) => (
                    <option key={currency.value} value={currency.value}>
                      {currency.symbol} {currency.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* PWA Install */}
              <div className="p-3">
                <div className="flex items-center gap-2 mb-2">
                  <Smartphone className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">App Installation</span>
                </div>
                {isInstalled ? (
                  <p className="text-xs text-success flex items-center gap-1">
                    <Download className="h-3 w-3" />
                    App installed
                  </p>
                ) : installPrompt ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={handleInstallApp}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Install App
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Use browser menu to install
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              <Link
                href="/categories"
                className="flex items-center justify-between p-3 hover:bg-muted/30 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">Manage Categories</span>
                </div>
              </Link>

              <Link
                href="/tags"
                className="flex items-center justify-between p-3 hover:bg-muted/30 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">Manage Tags</span>
                </div>
              </Link>

              <Link
                href="/import"
                className="flex items-center justify-between p-3 hover:bg-muted/30 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">Import Transactions</span>
                </div>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Account Actions */}
        <Card>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              <button
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 p-3 text-sm hover:bg-muted/30 transition-colors"
              >
                <LogOut className="h-4 w-4 text-muted-foreground" />
                Sign Out
              </button>
            </div>
          </CardContent>
        </Card>

        {/* Dev Panel */}
        <Card className="border-destructive/50">
          <CardHeader>
            <CardTitle className="text-sm text-destructive">Dev Panel</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {destructiveActionsDisabled && (
              <p className="text-muted-foreground text-xs">{DESTRUCTIVE_DISABLED_NOTE}</p>
            )}
            <input
              ref={importFileRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportData(file);
                e.target.value = '';
              }}
            />

            <Button
              variant="outline"
              size="sm"
              className="w-full text-blue-400 hover:text-blue-400 border-blue-400/50"
              onClick={() => setShowCurrencyConverter(!showCurrencyConverter)}
              disabled={destructiveActionsDisabled || converting || clearing || exporting}
            >
              <ArrowLeftRight className="h-4 w-4 mr-2" />
              Convert Account Currency
            </Button>

            {showCurrencyConverter && (
              <div className="space-y-2 p-3 rounded-lg bg-muted/30 border border-border">
                <select
                  value={convertAccountId}
                  onChange={(e) => setConvertAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md"
                >
                  <option value="">Select account...</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                  ))}
                </select>
                <select
                  value={convertToCurrency}
                  onChange={(e) => setConvertToCurrency(e.target.value as Currency)}
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md"
                >
                  {CURRENCIES.filter(c => {
                    const acct = accounts.find(a => a.id === convertAccountId);
                    return !acct || c.value !== acct.currency;
                  }).map(c => (
                    <option key={c.value} value={c.value}>{c.label} ({c.symbol})</option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handleConvertAccountCurrency}
                  disabled={!convertAccountId || converting}
                >
                  {converting ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Converting...</>
                  ) : 'Convert'}
                </Button>
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              className="w-full text-blue-400 hover:text-blue-400 border-blue-400/50"
              onClick={handleExportData}
              disabled={exporting || clearing}
            >
              <DatabaseBackup className="h-4 w-4 mr-2" />
              {exporting ? 'Exporting...' : 'Export All Data'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="w-full text-blue-400 hover:text-blue-400 border-blue-400/50"
              onClick={() => importFileRef.current?.click()}
              disabled={destructiveActionsDisabled || clearing || exporting}
            >
              <HardDriveUpload className="h-4 w-4 mr-2" />
              Import All Data
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="w-full text-primary hover:text-primary border-primary/50"
              onClick={handleRegenerateCategories}
              disabled={destructiveActionsDisabled || clearing}
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Regenerate Categories
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="w-full text-primary hover:text-primary border-primary/50"
              onClick={handleMergeDuplicateCategories}
              disabled={destructiveActionsDisabled || clearing}
            >
              <GitMerge className="h-4 w-4 mr-2" />
              Merge Duplicate Categories
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="w-full text-destructive hover:text-destructive border-destructive/50"
              onClick={handleDeleteTransactions}
              disabled={destructiveActionsDisabled || clearing}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete All Transactions
            </Button>

            <Button
              variant="destructive"
              size="sm"
              className="w-full"
              onClick={handleClearAllData}
              disabled={destructiveActionsDisabled || clearing}
            >
              <AlertTriangle className="h-4 w-4 mr-2" />
              Clear All Data
            </Button>
          </CardContent>
        </Card>
      </main>

    </div>
  );
}
