'use client';

import { useCallback, useState } from 'react';
import { toastManager } from '@/components/ui/toast';
import { useBackupReader, useUid } from '@/hooks/data';
import { backupFileName, makeBackup } from './backup';

/**
 * Export backup: reads everything fresh, writes one JSON file and downloads it (Blob + a temporary link, the way
 * prod does). `exporting` is true while it reads.
 */
export function useExportBackup(): { exportBackup: () => Promise<void>; exporting: boolean } {
  const read = useBackupReader();
  const uid = useUid();
  const [exporting, setExporting] = useState(false);

  const exportBackup = useCallback(async () => {
    setExporting(true);
    try {
      const now = new Date();
      const backup = makeBackup(await read(), uid, now);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = backupFileName(now);
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Revoke after the click has been handled, or some browsers cancel the download.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toastManager.add({ type: 'success', title: 'Backup saved', description: link.download });
    } catch (error) {
      console.error('Failed to export the backup', error);
      toastManager.add({ type: 'error', title: "Couldn't export the backup", description: 'Check the connection and try again.' });
    } finally {
      setExporting(false);
    }
  }, [read, uid]);

  return { exportBackup, exporting };
}
