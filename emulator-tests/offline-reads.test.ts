/**
 * TNX-127: with Firestore unreachable, the list reads behind the screens fail instead of resolving with an empty
 * offline cache (which Home showed as «0 ₴» and «Add an account»). Online they still return the user's documents.
 */
import { deleteApp } from 'firebase/app';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { disableNetwork, enableNetwork, terminate } from 'firebase/firestore';
import { accountRepository } from '@/core/repositories/AccountRepository';
import { budgetRepository } from '@/core/repositories/BudgetRepository';
import { categoryRepository } from '@/core/repositories/CategoryRepository';
import { importBatchRepository } from '@/core/repositories/ImportBatchRepository';
import { importedTransactionRepository } from '@/core/repositories/ImportedTransactionRepository';
import { scheduledTransactionRepository } from '@/core/repositories/ScheduledTransactionRepository';
import { tagRepository } from '@/core/repositories/TagRepository';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import { wishlistItemRepository } from '@/core/repositories/WishlistItemRepository';
import { wishlistRepository } from '@/core/repositories/WishlistRepository';
import app, { auth, db } from '@/lib/firebase';

let uid = '';

beforeAll(async () => {
  if (app.options.projectId !== 'demo-tinex') throw new Error(`Refusing to run against project ${app.options.projectId}`);
  const cred = await createUserWithEmailAndPassword(auth, `tnx127-${Date.now()}@tinex.test`, 'emulator-only-password');
  uid = cred.user.uid;
});

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

describe('list reads without a connection (emulator)', () => {
  it('online: the user\'s documents', async () => {
    const acc = await accountRepository.create(uid, { name: 'Offline', type: 'bank', currency: 'UAH', balance: 0, isDefault: false });
    await transactionRepository.create(uid, { accountId: acc, type: 'expense', categoryId: 'cat', amount: 1, description: 'a', date: new Date(2026, 11, 6) }, 'UAH');
    expect(await accountRepository.getByUserId(uid)).toHaveLength(1);
    expect(await transactionRepository.getByUserId(uid)).toHaveLength(1);
  });

  it('offline: every list read fails, none resolves with nothing', async () => {
    await disableNetwork(db);
    const reads: [string, () => Promise<unknown>][] = [
      ['accounts', () => accountRepository.getByUserId(uid)],
      ['transactions', () => transactionRepository.getByUserId(uid)],
      ['categories', () => categoryRepository.getByUserId(uid)],
      ['budgets', () => budgetRepository.getByUserId(uid)],
      ['scheduled', () => scheduledTransactionRepository.getAllByUserId(uid)],
      ['wishlists', () => wishlistRepository.getAll(uid)],
      ['tags', () => tagRepository.getByUserId(uid)],
      ['wishlist items', () => wishlistItemRepository.getByUserId(uid)],
      ['import batches', () => importBatchRepository.getByUserId(uid)],
      ['import map', () => importedTransactionRepository.getImportedMap(uid, 'monobank')],
      ['import hashes', () => importedTransactionRepository.getImportedHashes(uid, 'monobank')],
      ['duplicate check', () => importedTransactionRepository.isDuplicate(uid, 'h', 'monobank')],
    ];
    const outcomes = await Promise.all(reads.map(([name, read]) => read().then(() => `${name}: resolved`, () => `${name}: failed`)));
    expect(outcomes).toEqual(reads.map(([name]) => `${name}: failed`));
    await enableNetwork(db);
    expect(await accountRepository.getByUserId(uid)).toHaveLength(1);
  });
});
