import { readConfig } from '../config';
import { firestore } from '../firebase';
import { log } from '../log';
import { runBackup } from './backup';

/**
 * `node backup.cjs [--force]` — the nightly backup job (tinex-backup.service, started by tinex-backup.timer).
 * Folder: TINEX_BACKUP_DIR (default /var/backups/tinex). One JSON log line with the result; on failure an error
 * line and exit code 1, so `systemctl status tinex-backup` and the journal show it.
 */
async function main() {
  const dir = process.env.TINEX_BACKUP_DIR || '/var/backups/tinex';
  const started = Date.now();
  try {
    const db = firestore(readConfig());
    const r = await runBackup({ db, dir, force: process.argv.includes('--force') });
    log('info', r.status === 'written' ? 'backup written' : 'backup exists, skipped', {
      day: r.day,
      folder: r.folder,
      users: r.users,
      documents: r.documents,
      bytes: r.bytes,
      weekly: r.weekly,
      pruned: r.pruned.join(',') || null,
      ms: Date.now() - started,
    });
    process.exit(0);
  } catch (err) {
    log('error', 'backup failed', { dir, error: (err as Error).message, ms: Date.now() - started });
    process.exit(1);
  }
}

void main();
