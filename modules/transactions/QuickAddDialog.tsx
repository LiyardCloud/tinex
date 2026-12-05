'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { FormActions } from '@/components/tinex/form-actions';
import { toastManager } from '@/components/ui/toast';
import { useAuth } from '@/app/_providers/AuthProvider';
import { useAppData } from '@/app/_providers/AppDataProvider';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import type { CreateTransactionInput } from '@/core/models';
import { t } from '@/lib/i18n';
import AddTransactionForm, { ADD_TRANSACTION_FORM_ID } from './AddTransactionForm';
import AddTransferForm, { ADD_TRANSFER_FORM_ID } from './AddTransferForm';

type Mode = 'transaction' | 'transfer';

interface QuickAdd {
  open: (options?: { mode?: Mode }) => void;
}

const QuickAddContext = createContext<QuickAdd | null>(null);

/**
 * The shell's «+» (bottom bar, sidebar Add, the N key) until TNX-90 ports the add form:
 * the production add-transaction and add-transfer forms inside the kit's dialog
 * (bottom sheet on phones, centred on desktop). Removed with the legacy forms.
 */
export function QuickAddProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { accounts, refreshTransactions, refreshAccounts } = useAppData();
  const [mode, setMode] = useState<Mode | null>(null);
  const [loading, setLoading] = useState(false);

  const open = useCallback((options?: { mode?: Mode }) => setMode(options?.mode ?? 'transaction'), []);
  const close = () => setMode(null);
  const value = useMemo(() => ({ open }), [open]);

  const handleAddTransaction = async (data: CreateTransactionInput, currency: string) => {
    if (!user) return;
    try {
      await transactionRepository.create(user.uid, data, currency);
      await Promise.all([refreshTransactions(), refreshAccounts()]);
      toastManager.add({ type: 'success', title: t.shell.transactionAdded });
      close();
    } catch (error) {
      console.error('Failed to add transaction:', error);
      toastManager.add({ type: 'error', title: t.shell.addFailed, description: error instanceof Error ? error.message : undefined });
      throw error;
    }
  };

  const handleTransferAdded = async () => {
    await Promise.all([refreshTransactions(), refreshAccounts()]);
    toastManager.add({ type: 'success', title: t.shell.transferAdded });
    close();
  };

  const formId = mode === 'transfer' ? ADD_TRANSFER_FORM_ID : ADD_TRANSACTION_FORM_ID;

  return (
    <QuickAddContext.Provider value={value}>
      {children}
      <Dialog open={mode !== null} onOpenChange={(next) => !next && close()}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{mode === 'transfer' ? t.shell.addTransfer : t.shell.addTransaction}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {mode === 'transfer' ? (
              <AddTransferForm onSuccess={handleTransferAdded} onCancel={close} onLoadingChange={setLoading} accounts={accounts} />
            ) : (
              <AddTransactionForm onSubmit={handleAddTransaction} onCancel={close} onLoadingChange={setLoading} accounts={accounts} />
            )}
          </DialogPanel>
          <DialogFooter variant="bare">
            <FormActions
              formId={formId}
              className="w-full"
              disabled={loading}
              submitLabel={mode === 'transfer' ? t.shell.addTransfer : t.shell.addTransaction}
            />
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAdd {
  const value = useContext(QuickAddContext);
  if (!value) throw new Error('useQuickAdd needs <QuickAddProvider>');
  return value;
}
