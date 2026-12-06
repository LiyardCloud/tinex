/**
 * TNX-121: the change check other devices run — `count()` and `updatedAt > since` — against the emulators with the
 * security rules (the rules must allow both queries for the signed-in user).
 */
import { deleteApp } from 'firebase/app';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { terminate } from 'firebase/firestore';
import { accountRepository } from '@/core/repositories/AccountRepository';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import app, { auth, db } from '@/lib/firebase';

let uid = '';

beforeAll(async () => {
  if (app.options.projectId !== 'demo-tinex') throw new Error(`Refusing to run against project ${app.options.projectId}`);
  const cred = await createUserWithEmailAndPassword(auth, `tnx121-${Date.now()}@tinex.test`, 'emulator-only-password');
  uid = cred.user.uid;
});

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

describe('transactions change check (emulator)', () => {
  it('counts the user\'s transactions and returns only those changed after the cursor', async () => {
    const acc = await accountRepository.create(uid, { name: 'Sync', type: 'bank', currency: 'UAH', balance: 0, isDefault: false });
    const base = { accountId: acc, type: 'expense' as const, categoryId: 'cat', date: new Date(2026, 11, 6) };
    const [a, b] = await transactionRepository.createMany(uid, [
      { input: { ...base, amount: 1, description: 'old a' }, currency: 'UAH' },
      { input: { ...base, amount: 2, description: 'old b' }, currency: 'UAH' },
    ]);
    expect(await transactionRepository.countForUser(uid)).toBe(2);

    await new Promise((r) => setTimeout(r, 20));
    const cursor = new Date();
    expect(await transactionRepository.getChangedSince(uid, cursor)).toEqual([]);

    await new Promise((r) => setTimeout(r, 20));
    await transactionRepository.update({ id: a, amount: 5 });
    const c = await transactionRepository.create(uid, { ...base, amount: 3, description: 'new c' }, 'UAH');
    const changed = await transactionRepository.getChangedSince(uid, cursor);
    expect(changed.map((t) => t.id)).toEqual([a, c]);
    expect(changed[0].amount).toBe(5);

    await transactionRepository.delete(b);
    expect(await transactionRepository.countForUser(uid)).toBe(2);
  });
});
