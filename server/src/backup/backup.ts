import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { BACKUP_FORMAT_VERSION, type BackupData, type TinexBackup } from '@/core/models';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';

/**
 * Nightly backup of Firestore (TNX-117). The Spark plan has no managed export, so the server reads every
 * collection with firebase-admin and writes, for each night, a folder:
 *
 *   daily/2026-12-07/users/<uid>.json.gz   one person's data in the format of Settings → Restore from backup
 *   daily/2026-12-07/all.json.gz           every collection of FIREBASE_COLLECTIONS as stored (ids, ISO dates)
 *   daily/2026-12-07/manifest.json         counts, sizes, when
 *
 * 14 nightly folders are kept, plus 8 weekly ones (the first backup of each ISO week, hard-linked). Files are
 * 600, folders 700. Before writing, the job checks there is room for the backup twice over.
 */

export const KEEP_DAILY = 14;
export const KEEP_WEEKLY = 8;
/** Free space required: twice the last backup, and never less than this. */
export const MIN_FREE_BYTES = 200 * 1024 * 1024;

const gz = promisify(gzip);

/** The collections of a person's backup file (BackupData), in the order the app writes them. */
const USER_LISTS = {
  transactions: C.TRANSACTIONS,
  accounts: C.ACCOUNTS,
  categories: C.CATEGORIES,
  tags: C.TAGS,
  budgets: C.BUDGETS,
  wishlists: C.WISHLISTS,
  wishlistItems: C.WISHLIST_ITEMS,
  scheduledTransactions: C.SCHEDULED_TRANSACTIONS,
} as const;

export type Doc = Record<string, unknown> & { id: string };

/** Firestore values as JSON: Timestamps become ISO strings (what the app's backup files hold), recursively. */
export function plain(v: unknown): unknown {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') {
    // DocumentReference, GeoPoint and other SDK classes: their path or own fields.
    const ref = v as { path?: unknown; firestore?: unknown };
    if (typeof ref.path === 'string' && ref.firestore) return ref.path;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  }
  return v;
}

/** Every collection of FIREBASE_COLLECTIONS, document by document. */
export async function readAll(db: Firestore): Promise<Record<string, Doc[]>> {
  const names = [...new Set(Object.values(C))].sort();
  const out: Record<string, Doc[]> = {};
  for (const name of names) {
    const snap = await db.collection(name).get();
    out[name] = snap.docs.map((d) => ({ id: d.id, ...(plain(d.data()) as Record<string, unknown>) }));
  }
  return out;
}

/** One backup file per person: everyone with a document that has `userId`, or a userSettings document. */
export function userBackups(all: Record<string, Doc[]>, now: Date): Map<string, TinexBackup> {
  const uids = new Set<string>();
  for (const docs of Object.values(all)) for (const d of docs) if (typeof d.userId === 'string' && d.userId) uids.add(d.userId);
  for (const d of all[C.USER_SETTINGS] ?? []) uids.add(d.id);

  const byUser = (col: string, uid: string) => (all[col] ?? []).filter((d) => d.userId === uid);
  const out = new Map<string, TinexBackup>();
  for (const uid of [...uids].sort()) {
    const data = Object.fromEntries(Object.entries(USER_LISTS).map(([k, col]) => [k, byUser(col, uid)])) as unknown as BackupData;
    const settings = (all[C.USER_SETTINGS] ?? []).find((d) => d.id === uid || d.userId === uid);
    data.userSettings = (settings ?? null) as BackupData['userSettings'];
    out.set(uid, { app: 'tinex', version: BACKUP_FORMAT_VERSION, exportedAt: now.toISOString(), userId: uid, data });
  }
  return out;
}

/** `2026-12-07` (UTC): the name of the night's folder. */
export const dayName = (d: Date) => d.toISOString().slice(0, 10);

/** `2026-W49`: ISO week of a UTC day. */
export function weekName(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (t.getUTCDay() + 6) % 7; // Monday = 0
  t.setUTCDate(t.getUTCDate() - dow + 3); // Thursday of this week decides the year
  const week = Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Folder names to delete: everything but the newest `keep` (names sort by date). */
export function toPrune(names: string[], keep: number): string[] {
  return [...names].sort().reverse().slice(keep);
}

function dirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return n;
}

const listDirs = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name) : []);

function linkTree(from: string, to: string) {
  fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) linkTree(a, b);
    else fs.linkSync(a, b);
  }
}

export interface BackupResult {
  status: 'written' | 'skipped';
  day: string;
  folder: string;
  users: number;
  documents: number;
  bytes: number;
  weekly: string | null;
  pruned: string[];
}

export interface BackupOptions {
  db: Firestore;
  /** Root of the backups (`/var/backups/tinex`). */
  dir: string;
  now?: Date;
  /** Write again even if tonight's folder exists. */
  force?: boolean;
  /** Free bytes on the backup disk (tests stub it). */
  freeBytes?: (dir: string) => number;
}

const statFree = (dir: string) => {
  const s = fs.statfsSync(dir);
  return s.bavail * s.bsize;
};

/**
 * Writes tonight's backup unless it exists (the timer runs twice a night: a second run after a failed one, e.g.
 * when the Firestore read quota ran out, catches up), then keeps the newest folders. Throws on any failure.
 */
export async function runBackup({ db, dir, now = new Date(), force = false, freeBytes = statFree }: BackupOptions): Promise<BackupResult> {
  const daily = path.join(dir, 'daily');
  const weekly = path.join(dir, 'weekly');
  for (const d of [dir, daily, weekly]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });

  const day = dayName(now);
  const folder = path.join(daily, day);
  if (fs.existsSync(folder) && !force) {
    return { status: 'skipped', day, folder, users: 0, documents: 0, bytes: dirSize(folder), weekly: null, pruned: [] };
  }

  const last = toPrune(listDirs(daily), 0)[0];
  const need = Math.max(MIN_FREE_BYTES, 2 * (last ? dirSize(path.join(daily, last)) : 0));
  const free = freeBytes(dir);
  if (free < need) throw new Error(`Not enough free space for the backup: ${Math.round(free / 1e6)} MB free, ${Math.round(need / 1e6)} MB needed`);

  const all = await readAll(db);
  const users = userBackups(all, now);
  const documents = Object.values(all).reduce((n, docs) => n + docs.length, 0);

  // Written aside, then renamed: a folder under daily/ is always complete. Leftovers of a crashed run go first
  // (one run at a time: the systemd service is a oneshot).
  for (const e of fs.readdirSync(daily)) if (e.startsWith('.tmp-')) fs.rmSync(path.join(daily, e), { recursive: true, force: true });
  const tmp = path.join(daily, `.tmp-${day}-${process.pid}`);
  fs.mkdirSync(path.join(tmp, 'users'), { recursive: true, mode: 0o700 });
  const write = async (file: string, value: unknown) => fs.promises.writeFile(path.join(tmp, file), await gz(JSON.stringify(value)), { mode: 0o600 });
  for (const [uid, backup] of users) await write(path.join('users', `${uid.replace(/[^A-Za-z0-9_-]/g, '_')}.json.gz`), backup);
  await write('all.json.gz', { app: 'tinex-server', exportedAt: now.toISOString(), collections: all });
  const counts = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.length]));
  fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify({ exportedAt: now.toISOString(), users: users.size, documents, collections: counts }, null, 2), { mode: 0o600 });
  fs.rmSync(folder, { recursive: true, force: true });
  fs.renameSync(tmp, folder);
  fs.chmodSync(folder, 0o700);

  // The week's first backup is kept as the weekly one (hard links: no extra space while the daily one lives).
  const week = weekName(now);
  let weeklyMade: string | null = null;
  if (!fs.existsSync(path.join(weekly, week))) {
    linkTree(folder, path.join(weekly, week));
    weeklyMade = week;
  }

  const pruned: string[] = [];
  for (const name of toPrune(listDirs(daily), KEEP_DAILY)) {
    fs.rmSync(path.join(daily, name), { recursive: true, force: true });
    pruned.push(`daily/${name}`);
  }
  for (const name of toPrune(listDirs(weekly), KEEP_WEEKLY)) {
    fs.rmSync(path.join(weekly, name), { recursive: true, force: true });
    pruned.push(`weekly/${name}`);
  }
  return { status: 'written', day, folder, users: users.size, documents, bytes: dirSize(folder), weekly: weeklyMade, pruned };
}
