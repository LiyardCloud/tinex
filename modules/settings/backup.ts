import {
  BACKUP_FORMAT_VERSION,
  type BackupData,
  type BackupRecord,
  type RestorableBackup,
  type TinexBackup,
} from '@/core/models';
import { dateFmt } from '@/lib/date-format';

/**
 * Backup file logic for Settings · Data (ST1), pure. The file format is the one `main` writes (see
 * core/models/backup.ts), so a backup made before v2 restores and a v2 backup restores on `main`.
 */

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The backup object written to the file. */
export function makeBackup(data: BackupData, userId: string, now: Date = new Date()): TinexBackup {
  return { app: 'tinex', version: BACKUP_FORMAT_VERSION, exportedAt: now.toISOString(), userId, data };
}

/** `tinex-backup-2026-12-05.json` (the day of export, as prod names it). */
export const backupFileName = (now: Date = new Date()) => `tinex-backup-${now.toISOString().slice(0, 10)}.json`;

const isRecord = (v: unknown): v is BackupRecord => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Lists every backup has (`main` and v2 exports always write them). */
const REQUIRED = ['accounts', 'transactions', 'categories'] as const;
/** Lists an older or hand-trimmed backup may lack: restored as empty. */
const OPTIONAL = ['tags', 'budgets', 'wishlists', 'wishlistItems', 'scheduledTransactions'] as const;

/**
 * Reads a backup file's text. Null — «Not a Tinex backup» — when it is not JSON, has another `app`, has neither
 * `app: 'tinex'` nor a `version`, or its `data` lacks the accounts / transactions / categories lists (or any list
 * is not a list of objects).
 */
export function readBackup(text: string): RestorableBackup | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(json)) return null;
  if (json.app !== undefined && json.app !== 'tinex') return null;
  const hasVersion = typeof json.version === 'string' || typeof json.version === 'number';
  if (json.app !== 'tinex' && !hasVersion) return null;
  const d = json.data;
  if (!isRecord(d)) return null;

  const list = (v: unknown): BackupRecord[] | null => (Array.isArray(v) && v.every(isRecord) ? v : null);
  const required = REQUIRED.map((k) => list(d[k]));
  if (required.some((l) => l === null)) return null;
  const optional = OPTIONAL.map((k) => (d[k] === undefined || d[k] === null ? [] : list(d[k])));
  if (optional.some((l) => l === null)) return null;
  if (d.userSettings !== undefined && d.userSettings !== null && !isRecord(d.userSettings)) return null;

  const [accounts, transactions, categories] = required as BackupRecord[][];
  const [tags, budgets, wishlists, wishlistItems, scheduledTransactions] = optional as BackupRecord[][];
  return {
    exportedAt: typeof json.exportedAt === 'string' ? json.exportedAt : '',
    data: {
      accounts,
      transactions,
      categories,
      tags,
      budgets,
      wishlists,
      wishlistItems,
      scheduledTransactions,
      userSettings: isRecord(d.userSettings) ? d.userSettings : null,
    },
  };
}

/** Transactions as the person counts them: a transfer (Transfer Out + Transfer In with one `pairId`) is one. */
export function transactionCount(transactions: readonly { pairId?: unknown }[]): number {
  const pairs = new Set<string>();
  let single = 0;
  for (const t of transactions) {
    if (typeof t.pairId === 'string' && t.pairId) pairs.add(t.pairId);
    else single += 1;
  }
  return single + pairs.size;
}

/** «2 accounts · 120 transactions» for a backup or for what the person has now. */
export function countsLabel(data: { accounts: readonly unknown[]; transactions: readonly { pairId?: unknown }[] }): string {
  return `${plural(data.accounts.length, 'account')} · ${plural(transactionCount(data.transactions), 'transaction')}`;
}

/** «5 December 2026» for the restore confirmation; «an unknown date» when the file has none. */
export function backupDate(iso: string): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? dateFmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(d) : 'an unknown date';
}
