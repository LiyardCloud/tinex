'use client';

import { useConfirm } from '@/components/tinex/confirm-dialog';
import { toastManager } from '@/components/ui/toast';
import type { ImportBatch } from '@/core/models';
import { useUndoImport } from '@/hooks/data';
import { txCount } from './logic';

/**
 * Undo of a whole import (Recent imports, Done): asks first, then deletes its transactions (balances restored),
 * their hashes and the batch. `left`: how many of its transactions still exist (some may have been deleted by hand).
 * Resolves true when the import was undone.
 */
export function useUndoImportFlow(): { undo: (batch: ImportBatch, left: number) => Promise<boolean>; pending: boolean } {
  const askConfirm = useConfirm();
  const mutation = useUndoImport();
  const undo = async (batch: ImportBatch, left: number) => {
    const ok = await askConfirm({
      title: 'Undo this import?',
      description: `${txCount(left)} from ${batch.fileName} will be deleted, with any changes you made to them. You can import the file again later.`,
      confirmLabel: 'Undo import',
      destructive: true,
    });
    if (!ok) return false;
    try {
      const removed = await mutation.mutateAsync(batch.id);
      toastManager.add({ type: 'success', title: `Import undone · ${removed} removed` });
      return true;
    } catch (error) {
      console.error('Failed to undo import:', error);
      toastManager.add({ type: 'error', title: "Couldn't undo the import", description: 'Check the connection and try again.' });
      return false;
    }
  };
  return { undo, pending: mutation.isPending };
}
