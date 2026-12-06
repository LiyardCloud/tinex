/**
 * TNX-126: Restore from backup brings back the user's settings, the date format included (an export already
 * carries it). Emulator only: a fresh user, an empty backup with settings.
 */
import { deleteApp } from 'firebase/app';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { terminate } from 'firebase/firestore';
import { backupRepository } from '@/core/repositories/BackupRepository';
import { userSettingsRepository } from '@/core/repositories/UserSettingsRepository';
import app, { auth, db } from '@/lib/firebase';

let uid = '';

beforeAll(async () => {
  if (app.options.projectId !== 'demo-tinex') throw new Error(`Refusing to run against project ${app.options.projectId}`);
  const cred = await createUserWithEmailAndPassword(auth, `tnx126-${Date.now()}@tinex.test`, 'emulator-only-password');
  uid = cred.user.uid;
});

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

const empty = { transactions: [], accounts: [], categories: [], tags: [], budgets: [], wishlists: [], wishlistItems: [], scheduledTransactions: [] };

describe('restore settings (emulator)', () => {
  it('restores base currency, number format and date format', async () => {
    await backupRepository.restore(uid, {
      exportedAt: new Date().toISOString(),
      data: { ...empty, userSettings: { baseCurrency: 'USD', numberFormat: 'de-DE', dateFormat: 'mdy', notifications: { budgets: true, scheduled: false, weekly: true } } },
    });
    const s = await userSettingsRepository.get(uid);
    expect(s).toMatchObject({ baseCurrency: 'USD', numberFormat: 'de-DE', dateFormat: 'mdy', notifications: { budgets: true, scheduled: false, weekly: true } });
  });

  it('an unknown date format in the file is left out', async () => {
    await backupRepository.restore(uid, {
      exportedAt: new Date().toISOString(),
      data: { ...empty, userSettings: { baseCurrency: 'EUR', dateFormat: 'dd/mm' } },
    });
    const s = await userSettingsRepository.get(uid);
    expect(s?.baseCurrency).toBe('EUR');
    expect(s?.dateFormat).toBe('mdy');
  });
});
