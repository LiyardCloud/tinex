import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Timestamp } from 'firebase-admin/firestore';
import { createSeed } from '../../scripts/seed-emulator/mock/seed';
import { toProduction } from '../../scripts/seed-emulator/transform';
import { readBackup } from '@/modules/settings/backup';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { KEEP_DAILY, KEEP_WEEKLY, MIN_FREE_BYTES, plain, runBackup, toPrune, userBackups, weekName } from '../src/backup/backup';
import { closeDb, db, newUid, writeSeed } from './v1-helpers';

/**
 * TNX-117: the nightly backup. Rotation and names are pure; the run itself reads the Firestore emulator with the
 * seed of a test user and must leave a user file that Settings → Restore from backup accepts.
 */
const now = new Date(Date.UTC(2026, 11, 7, 1, 30));
const uid = newUid('backup');
const docs = toProduction(createSeed(now), uid, now, '1.3.0');
const plenty = () => 10 * MIN_FREE_BYTES;

let root: string;
beforeAll(() => writeSeed(uid, docs));
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'tinex-backup-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
afterAll(closeDb);

const gunzipJson = (file: string) => JSON.parse(gunzipSync(fs.readFileSync(file)).toString('utf8'));
const mode = (p: string) => fs.statSync(p).mode & 0o777;

describe('names and rotation', () => {
  it('ISO weeks, including the turn of the year', () => {
    expect(weekName(new Date('2026-12-07T01:30:00Z'))).toBe('2026-W50'); // Monday
    expect(weekName(new Date('2026-12-06T23:00:00Z'))).toBe('2026-W49'); // Sunday
    expect(weekName(new Date('2026-01-01T00:00:00Z'))).toBe('2026-W01'); // Thursday
    expect(weekName(new Date('2027-01-01T00:00:00Z'))).toBe('2026-W53'); // Friday of 2026's last week
    expect(weekName(new Date('2025-12-29T00:00:00Z'))).toBe('2026-W01'); // Monday of 2026's first week
  });

  it('keeps the newest folders', () => {
    expect(toPrune(['2026-12-03', '2026-12-01', '2026-12-02'], 2)).toEqual(['2026-12-01']);
    expect(toPrune(['a'], 14)).toEqual([]);
  });

  it('Timestamps become ISO strings, nested too', () => {
    const t = Timestamp.fromDate(new Date('2026-12-01T10:00:00Z'));
    expect(plain({ a: t, b: [t, { c: t }], d: 1, e: null })).toEqual({
      a: '2026-12-01T10:00:00.000Z',
      b: ['2026-12-01T10:00:00.000Z', { c: '2026-12-01T10:00:00.000Z' }],
      d: 1,
      e: null,
    });
  });

  it('a person with only settings still gets a file', () => {
    const files = userBackups({ [C.USER_SETTINGS]: [{ id: 'lonely', baseCurrency: 'UAH' }] }, now);
    expect([...files.keys()]).toEqual(['lonely']);
    expect(files.get('lonely')?.data.transactions).toEqual([]);
  });
});

describe('runBackup on the emulator', () => {
  it('writes a user file that Restore from backup accepts, with every document of the user', async () => {
    const r = await runBackup({ db, dir: root, now, freeBytes: plenty });
    expect(r.status).toBe('written');
    expect(r.weekly).toBe('2026-W50');
    expect(r.documents).toBeGreaterThan(0);

    const folder = path.join(root, 'daily', '2026-12-07');
    const file = path.join(folder, 'users', `${uid}.json.gz`);
    const backup = readBackup(gunzipSync(fs.readFileSync(file)).toString('utf8'));
    expect(backup).not.toBeNull();
    const d = backup!.data;
    expect(d.accounts).toHaveLength(docs.accounts.length);
    expect(d.transactions).toHaveLength(docs.transactions.length);
    expect(d.categories).toHaveLength(docs.categories.length);
    expect(d.budgets).toHaveLength(docs.budgets.length);
    expect(d.scheduledTransactions).toHaveLength(docs.scheduledTransactions.length);
    expect(d.wishlists).toHaveLength(docs.wishlists.length);
    expect(d.wishlistItems).toHaveLength(docs.wishlistItems.length);
    expect(d.userSettings?.id).toBe(uid);
    // Dates as the app's export writes them; ids kept (restore maps them to new ones).
    const tx = d.transactions[0];
    expect(typeof tx.date).toBe('string');
    expect(new Date(tx.date as string).toISOString()).toBe(tx.date);
    expect(String(tx.id).startsWith(uid)).toBe(true);
    expect(d.transactions.every((t) => t.userId === uid)).toBe(true);

    const all = gunzipJson(path.join(folder, 'all.json.gz'));
    expect(Object.keys(all.collections).sort()).toEqual([...new Set(Object.values(C))].sort());
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    expect(manifest.documents).toBe(r.documents);
    expect(manifest.users).toBe(r.users);

    // Only the owner reads it.
    expect(mode(folder)).toBe(0o700);
    expect(mode(file)).toBe(0o600);
    expect(mode(path.join(folder, 'all.json.gz'))).toBe(0o600);
    // The weekly copy is the same files (hard links).
    expect(fs.statSync(path.join(root, 'weekly', '2026-W50', 'users', `${uid}.json.gz`)).ino).toBe(fs.statSync(file).ino);
    expect(fs.readdirSync(path.join(root, 'daily')).filter((n) => n.startsWith('.'))).toEqual([]);
  });

  it('removes what a crashed run left', async () => {
    fs.mkdirSync(path.join(root, 'daily', '.tmp-2026-12-05-999', 'users'), { recursive: true });
    await runBackup({ db, dir: root, now, freeBytes: plenty });
    expect(fs.readdirSync(path.join(root, 'daily'))).toEqual(['2026-12-07']);
  });

  it('skips a night already written, writes again with force', async () => {
    await runBackup({ db, dir: root, now, freeBytes: plenty });
    const again = await runBackup({ db, dir: root, now, freeBytes: plenty });
    expect(again.status).toBe('skipped');
    const forced = await runBackup({ db, dir: root, now, force: true, freeBytes: plenty });
    expect(forced.status).toBe('written');
    expect(forced.weekly).toBeNull();
  });

  it('keeps 14 nightly and 8 weekly folders', async () => {
    for (let i = 1; i <= 20; i++) fs.mkdirSync(path.join(root, 'daily', `2026-11-${String(i).padStart(2, '0')}`), { recursive: true });
    for (let i = 30; i <= 40; i++) fs.mkdirSync(path.join(root, 'weekly', `2026-W${i}`), { recursive: true });
    const r = await runBackup({ db, dir: root, now, freeBytes: plenty });
    const daily = fs.readdirSync(path.join(root, 'daily')).sort();
    const weekly = fs.readdirSync(path.join(root, 'weekly')).sort();
    expect(daily).toHaveLength(KEEP_DAILY);
    expect(daily[daily.length - 1]).toBe('2026-12-07');
    expect(daily[0]).toBe('2026-11-08');
    expect(weekly).toHaveLength(KEEP_WEEKLY);
    expect(weekly[weekly.length - 1]).toBe('2026-W50');
    expect(r.pruned).toContain('daily/2026-11-01');
    expect(r.pruned).toContain('weekly/2026-W30');
  });

  it('refuses to start without room for it, writing nothing', async () => {
    await expect(runBackup({ db, dir: root, now, freeBytes: () => MIN_FREE_BYTES - 1 })).rejects.toThrow(/Not enough free space/);
    expect(fs.readdirSync(path.join(root, 'daily'))).toEqual([]);
  });
});
