import type { BackupData } from '@/core/models';
import { plural } from '@/lib/utils';
import { backupDate, backupFileName, countsLabel, makeBackup, readBackup, transactionCount } from '@/modules/settings/backup';

const DATA = {
  transactions: [
    { id: 't1', accountId: 'a1', amount: 10, type: 'expense' },
    { id: 't2', accountId: 'a1', amount: 5, type: 'transfer', pairId: 'p1' },
    { id: 't3', accountId: 'a2', amount: 5, type: 'transfer', pairId: 'p1' },
  ],
  accounts: [{ id: 'a1' }, { id: 'a2' }],
  categories: [{ id: 'c1' }],
  tags: [],
  budgets: [],
  wishlists: [],
  wishlistItems: [],
  scheduledTransactions: [],
  userSettings: { baseCurrency: 'UAH' },
} as unknown as BackupData;

/** What `main` (prod Settings → Export All Data) writes: no `app`, `version: '1'`. */
const PROD_BACKUP = { exportedAt: '2026-11-30T10:00:00.000Z', version: '1', userId: 'u1', data: DATA };

describe('makeBackup / backupFileName', () => {
  const now = new Date('2026-12-05T12:00:00.000Z');

  it('writes the prod format plus app: tinex', () => {
    const b = makeBackup(DATA, 'u1', now);
    expect(Object.keys(b).sort()).toEqual(['app', 'data', 'exportedAt', 'userId', 'version']);
    expect(b).toMatchObject({ app: 'tinex', version: '1', exportedAt: '2026-12-05T12:00:00.000Z', userId: 'u1' });
    expect(Object.keys(b.data).sort()).toEqual(
      ['accounts', 'budgets', 'categories', 'scheduledTransactions', 'tags', 'transactions', 'userSettings', 'wishlistItems', 'wishlists'],
    );
  });

  it('names the file by the export day', () => {
    expect(backupFileName(now)).toBe('tinex-backup-2026-12-05.json');
  });

  it('a v2 export reads back', () => {
    const back = readBackup(JSON.stringify(makeBackup(DATA, 'u1', now)));
    expect(back?.exportedAt).toBe('2026-12-05T12:00:00.000Z');
    expect(back?.data.transactions).toHaveLength(3);
  });
});

describe('readBackup', () => {
  it('accepts a backup made by main (no app field)', () => {
    const b = readBackup(JSON.stringify(PROD_BACKUP));
    expect(b).not.toBeNull();
    expect(b?.data.accounts).toHaveLength(2);
    expect(b?.data.userSettings).toEqual({ baseCurrency: 'UAH' });
  });

  it('fills lists an older backup lacks with empty ones', () => {
    const core = { accounts: DATA.accounts, transactions: DATA.transactions, categories: DATA.categories };
    const b = readBackup(JSON.stringify({ ...PROD_BACKUP, data: core }));
    expect(b?.data).toMatchObject({ tags: [], budgets: [], wishlists: [], wishlistItems: [], scheduledTransactions: [], userSettings: null });
  });

  it.each([
    ['not JSON', 'hello'],
    ['JSON that is not an object', '[1,2]'],
    ['another app', JSON.stringify({ ...PROD_BACKUP, app: 'other' })],
    ['no version and no app', JSON.stringify({ exportedAt: 'x', data: DATA })],
    ['no data', JSON.stringify({ version: '1' })],
    ['data without accounts', JSON.stringify({ version: '1', data: { transactions: [], categories: [] } })],
    ['transactions not a list', JSON.stringify({ version: '1', data: { ...DATA, transactions: {} } })],
    ['a list of non-objects', JSON.stringify({ version: '1', data: { ...DATA, categories: [1, 2] } })],
    ['an optional list of the wrong kind', JSON.stringify({ version: '1', data: { ...DATA, budgets: 'x' } })],
    ['settings that are not an object', JSON.stringify({ version: '1', data: { ...DATA, userSettings: 'x' } })],
  ])('is null («Not a Tinex backup») for %s', (_label, text) => {
    expect(readBackup(text)).toBeNull();
  });

  it('keeps an unknown export date empty', () => {
    expect(readBackup(JSON.stringify({ app: 'tinex', data: DATA }))?.exportedAt).toBe('');
  });
});

describe('counts', () => {
  it('counts a transfer pair once', () => {
    expect(transactionCount(DATA.transactions)).toBe(2);
    expect(transactionCount([])).toBe(0);
  });

  it('labels accounts and transactions with plurals', () => {
    expect(countsLabel(DATA)).toBe('2 accounts · 2 transactions');
    expect(countsLabel({ accounts: [{}], transactions: [{}] })).toBe('1 account · 1 transaction');
    expect(plural(0, 'budget')).toBe('0 budgets');
  });

  it('writes the backup date in words', () => {
    expect(backupDate('2026-12-05T12:00:00.000Z')).toBe('5 December 2026');
    expect(backupDate('')).toBe('an unknown date');
    expect(backupDate('garbage')).toBe('an unknown date');
  });
});
