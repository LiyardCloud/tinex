import { readConfig } from '../config';
import { firestore } from '../firebase';
import { log } from '../log';
import { runBackup } from './backup';

/** 40 % of the Spark plan's daily reads. */
const READ_WARN = 20_000;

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
    // Every document is a read of the free tier's 50 000 a day, shared with the app.
    if (r.documents > READ_WARN) log('warn', 'backup reads a large share of the daily Firestore read quota', { documents: r.documents, quota: 50_000 });
    process.exit(0);
  } catch (err) {
    log('error', 'backup failed', { dir, error: (err as Error).message, ms: Date.now() - started });
    process.exit(1);
  }
}

void main();
