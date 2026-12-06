/**
 * TNX-119: transaction writes and their balance change are one batch with `increment`. Runs against the emulators
 * through the app's own client SDK (lib/firebase.ts), signed in as a fresh user, so the security rules apply.
 */
import { deleteApp } from 'firebase/app';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { addDoc, collection, doc, getDoc, getDocs, query, terminate, Timestamp, where } from 'firebase/firestore';
import type { CreateTransactionInput } from '@/core/models';
import { accountRepository } from '@/core/repositories/AccountRepository';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import app, { auth, db } from '@/lib/firebase';

let uid = '';
const balance = async (id: string) => (await getDoc(doc(db, 'accounts', id))).data()?.balance as number;
const expense = (accountId: string, amount: number, extra: Partial<CreateTransactionInput> = {}): CreateTransactionInput => ({
  accountId, amount, type: 'expense', categoryId: 'cat', description: `e${amount}`, date: new Date(2026, 11, 6), ...extra,
});
const newAccount = (name: string, start: number) =>
  accountRepository.create(uid, { name, type: 'bank', currency: 'UAH', balance: start, isDefault: false });

beforeAll(async () => {
  if (app.options.projectId !== 'demo-tinex') throw new Error(`Refusing to run against project ${app.options.projectId}`);
  const cred = await createUserWithEmailAndPassword(auth, `tnx119-${Date.now()}@tinex.test`, 'emulator-only-password');
  uid = cred.user.uid;
});

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

describe('atomic balance updates (emulator)', () => {
  it('10 expenses written at once move the balance by exactly their sum', async () => {
    const acc = await newAccount('Parallel', 1000);
    const amounts = [1.1, 2.2, 3.3, 4.4, 5.5, 6.6, 7.7, 8.8, 9.9, 10.01];
    await Promise.all(amounts.map((a) => transactionRepository.create(uid, expense(acc, a), 'UAH')));
    expect(await balance(acc)).toBeCloseTo(1000 - 59.51, 6);
  });

  it('a failed batch leaves neither the transaction nor a balance change', async () => {
    const acc = await newAccount('Atomic', 500);
    // The second item points at an account that does not exist: its balance update fails the whole batch.
    await expect(
      transactionRepository.createMany(uid, [
        { input: expense(acc, 50, { description: 'atomic-ok' }), currency: 'UAH' },
        { input: expense('no-such-account', 50, { description: 'atomic-bad' }), currency: 'UAH' },
      ]),
    ).rejects.toThrow();
    expect(await balance(acc)).toBe(500);
    const left = await getDocs(query(collection(db, 'transactions'), where('userId', '==', uid), where('description', '==', 'atomic-ok')));
    expect(left.size).toBe(0);
  });

  it('an edit that moves the transaction to another account changes both balances', async () => {
    const a = await newAccount('From', 100);
    const b = await newAccount('To', 100);
    const id = await transactionRepository.create(uid, expense(a, 30), 'UAH');
    await transactionRepository.update({ id, accountId: b, amount: 40 });
    expect(await balance(a)).toBe(100);
    expect(await balance(b)).toBe(60);
  });

  it('a transfer pair and its delete each move both accounts in one write', async () => {
    const a = await newAccount('Out', 200);
    const b = await newAccount('In', 0);
    const ids = await transactionRepository.createMany(uid, [
      { input: expense(a, 120, { pairId: 'p1' }), currency: 'UAH' },
      { input: { ...expense(b, 120, { pairId: 'p1' }), type: 'income' }, currency: 'UAH' },
    ]);
    expect([await balance(a), await balance(b)]).toEqual([80, 120]);
    await transactionRepository.deleteMany(ids);
    expect([await balance(a), await balance(b)]).toEqual([200, 0]);
  });

  it('a delete also removes the statement record, so the row can be imported again', async () => {
    const acc = await newAccount('Import', 0);
    const id = await transactionRepository.create(uid, expense(acc, 9), 'UAH');
    await addDoc(collection(db, 'importedTransactions'), {
      userId: uid, transactionId: id, hash: 'h1', source: 'monobank', importDate: Timestamp.now(), createdAt: Timestamp.now(),
    });
    await transactionRepository.delete(id);
    const left = await getDocs(query(collection(db, 'importedTransactions'), where('userId', '==', uid), where('transactionId', '==', id)));
    expect(left.size).toBe(0);
    expect(await balance(acc)).toBe(0);
  });

  it('deleting a transaction another device already deleted is not an error', async () => {
    const acc = await newAccount('Gone', 10);
    const id = await transactionRepository.create(uid, expense(acc, 4), 'UAH');
    await transactionRepository.delete(id);
    await expect(transactionRepository.delete(id)).resolves.toBeUndefined();
    expect(await balance(acc)).toBe(10);
  });

  it('a balance edit in Edit account is a change: a write from another device in between is kept', async () => {
    const acc = await newAccount('Edit', 100);
    // Another device adds an expense after this device showed 100.
    await transactionRepository.create(uid, expense(acc, 25), 'UAH');
    // This device: the person types 150 over the 100 it shows → +50.
    await accountRepository.update({ id: acc, balanceChange: 50 });
    expect(await balance(acc)).toBe(125);
  });
});
