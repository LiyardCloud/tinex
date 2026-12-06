import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  query,
  where,
  orderBy,
  Timestamp,
  getDoc,
  writeBatch,
  increment,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Account, AccountConversionPlan, CreateAccountInput, UpdateAccountInput } from '@/core/models';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

export class AccountRepository {
  private collectionName = FIREBASE_COLLECTIONS.ACCOUNTS;

  /**
   * Create a new account
   */
  async create(userId: string, input: CreateAccountInput): Promise<string> {
    const account: any = {
      userId,
      name: input.name,
      type: input.type,
      currency: input.currency,
      balance: input.balance,
      isDefault: input.isDefault || false,
      createdAt: Timestamp.fromDate(new Date()),
      updatedAt: Timestamp.fromDate(new Date()),
    };

    // Only add optional fields if they have values
    if (input.color) account.color = input.color;
    if (input.icon) account.icon = input.icon;
    if (input.notes) account.notes = input.notes;
    if (input.isSaving !== undefined) account.isSaving = input.isSaving;
    if (input.archived) account.archived = true;

    const docRef = await addDoc(collection(db, this.collectionName), account);

    return docRef.id;
  }

  /**
   * Get account by ID
   */
  async getById(id: string): Promise<Account | null> {
    const docSnap = await getDocs(
      query(collection(db, this.collectionName), where('__name__', '==', id))
    );

    if (docSnap.empty) return null;

    const data = docSnap.docs[0].data();
    return this.mapToAccount(id, data);
  }

  /**
   * Get all accounts for a user
   */
  async getByUserId(userId: string): Promise<Account[]> {
    const q = query(
      collection(db, this.collectionName),
      where('userId', '==', userId),
      orderBy('isDefault', 'desc'),
      orderBy('createdAt', 'asc')
    );

    const querySnapshot = await getDocsFromServer(q);
    return querySnapshot.docs.map((doc) => this.mapToAccount(doc.id, doc.data()));
  }

  /**
   * Get default account for a user
   */
  async getDefaultAccount(userId: string): Promise<Account | null> {
    const q = query(
      collection(db, this.collectionName),
      where('userId', '==', userId),
      where('isDefault', '==', true)
    );

    const querySnapshot = await getDocs(q);
    if (querySnapshot.empty) return null;

    const doc = querySnapshot.docs[0];
    return this.mapToAccount(doc.id, doc.data());
  }

  /**
   * Update an account
   */
  async update(input: UpdateAccountInput): Promise<void> {
    const { id, balanceChange, ...updateData } = input;
    const docRef = doc(db, this.collectionName, id);

    const updates: any = {
      ...updateData,
      updatedAt: Timestamp.fromDate(new Date()),
    };
    // A balance edit is a change, not a value: another device's writes in between are kept (TNX-119).
    if (balanceChange !== undefined) {
      delete updates.balance;
      if (Math.round(balanceChange * 100) !== 0) updates.balance = increment(Math.round(balanceChange * 100) / 100);
    }

    await updateDoc(docRef, updates);
  }

  /**
   * Set account as default (and unset others)
   */
  async setDefault(userId: string, accountId: string): Promise<void> {
    // Get all user accounts
    const accounts = await this.getByUserId(userId);

    // Update all accounts
    const updates = accounts.map(async (account) => {
      const docRef = doc(db, this.collectionName, account.id);
      await updateDoc(docRef, {
        isDefault: account.id === accountId,
        updatedAt: Timestamp.fromDate(new Date()),
      });
    });

    await Promise.all(updates);
  }

  /**
   * Delete an account with all its history (A1): its transactions, the other leg of each of its transfers
   * (that account's balance gets the money back, as TransactionRepository.delete does), their import records
   * and its scheduled payments. Before, only the account document went and its transactions were left orphaned.
   */
  async delete(id: string): Promise<void> {
    const accountRef = doc(db, this.collectionName, id);
    const snap = await getDoc(accountRef);
    if (!snap.exists()) return;
    const userId = snap.data().userId as string;
    const txCol = collection(db, FIREBASE_COLLECTIONS.TRANSACTIONS);

    const own = await getDocs(query(txCol, where('userId', '==', userId), where('accountId', '==', id)));
    const pairIds = [...new Set(own.docs.map((d) => d.data().pairId as string | undefined).filter((p): p is string => !!p))];
    const partners: { ref: DocumentReference; id: string; accountId: string; amount: number; type: string }[] = [];
    for (let i = 0; i < pairIds.length; i += 30) {
      const legs = await getDocs(query(txCol, where('userId', '==', userId), where('pairId', 'in', pairIds.slice(i, i + 30))));
      for (const d of legs.docs) {
        const t = d.data();
        if (t.accountId !== id) partners.push({ ref: d.ref, id: d.id, accountId: t.accountId, amount: t.amount, type: t.type });
      }
    }
    const txIds = [...own.docs.map((d) => d.id), ...partners.map((p) => p.id)];
    const imported: DocumentReference[] = [];
    for (let i = 0; i < txIds.length; i += 30) {
      const rec = await getDocs(
        query(collection(db, FIREBASE_COLLECTIONS.IMPORTED_TRANSACTIONS), where('userId', '==', userId), where('transactionId', 'in', txIds.slice(i, i + 30))),
      );
      imported.push(...rec.docs.map((d) => d.ref));
    }
    const scheduled = await getDocs(
      query(collection(db, FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS), where('userId', '==', userId), where('accountId', '==', id)),
    );

    // Partner legs leave their own accounts: undo their effect on those balances. Legs whose account is gone
    // (orphans left by the old delete) are only deleted: updating a missing document would fail the batch.
    const back = new Map<string, number>();
    for (const p of partners) back.set(p.accountId, (back.get(p.accountId) ?? 0) + (p.type === 'income' ? -p.amount : p.amount));
    // (Rules deny reading a missing document, so the user's accounts are listed instead of read one by one.)
    if (back.size > 0) {
      const mine = await getDocs(query(collection(db, this.collectionName), where('userId', '==', userId)));
      const ids = new Set(mine.docs.map((d) => d.id));
      for (const accountId of [...back.keys()]) if (!ids.has(accountId)) back.delete(accountId);
    }

    const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [
      ...own.docs.map((d) => (b: ReturnType<typeof writeBatch>) => b.delete(d.ref)),
      ...partners.map((p) => (b: ReturnType<typeof writeBatch>) => b.delete(p.ref)),
      ...imported.map((r) => (b: ReturnType<typeof writeBatch>) => b.delete(r)),
      ...scheduled.docs.map((d) => (b: ReturnType<typeof writeBatch>) => b.delete(d.ref)),
      ...[...back].map(([accountId, delta]) => (b: ReturnType<typeof writeBatch>) =>
        b.update(doc(db, this.collectionName, accountId), { balance: increment(delta), updatedAt: Timestamp.fromDate(new Date()) }),
      ),
    ];
    await this.commitInChunks(ops);
    await deleteDoc(accountRef);
  }

  /** Moves an account with its history to another currency in batches (plan from `accountConversion`). */
  async applyConversion(plan: AccountConversionPlan, fields: Partial<Omit<UpdateAccountInput, 'id' | 'currency' | 'balance'>> = {}): Promise<void> {
    const now = Timestamp.fromDate(new Date());
    const txCol = FIREBASE_COLLECTIONS.TRANSACTIONS;
    // The client loads only active scheduled payments; paused ones of this account move at the same rate.
    const account = await getDoc(doc(db, this.collectionName, plan.accountId));
    const planned = new Set(plan.scheduled.map((s) => s.id));
    const paused = account.exists()
      ? (
          await getDocs(
            query(
              collection(db, FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS),
              where('userId', '==', account.data().userId),
              where('accountId', '==', plan.accountId),
            ),
          )
        ).docs.filter((d) => !planned.has(d.id))
      : [];
    const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [
      ...paused.map((d) => (b: ReturnType<typeof writeBatch>) =>
        b.update(d.ref, { amount: Math.round((d.data().amount as number) * plan.rate * 100) / 100, currency: plan.currency, updatedAt: now }),
      ),
      ...plan.transactions.map(({ id, ...patch }) => (b: ReturnType<typeof writeBatch>) => b.update(doc(db, txCol, id), { ...patch, updatedAt: now })),
      ...plan.scheduled.map(({ id, ...patch }) => (b: ReturnType<typeof writeBatch>) =>
        b.update(doc(db, FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS, id), { ...patch, updatedAt: now }),
      ),
    ];
    await this.commitInChunks(ops);
    await updateDoc(doc(db, this.collectionName, plan.accountId), { ...fields, currency: plan.currency, balance: plan.balance, updatedAt: now });
  }

  /** Firestore batches hold at most 500 writes. */
  private async commitInChunks(ops: ((b: ReturnType<typeof writeBatch>) => void)[]): Promise<void> {
    for (let i = 0; i < ops.length; i += 450) {
      const batch = writeBatch(db);
      ops.slice(i, i + 450).forEach((op) => op(batch));
      await batch.commit();
    }
  }

  /**
   * Delete all accounts for a user
   */
  async deleteAllForUser(userId: string): Promise<void> {
    const q = query(collection(db, this.collectionName), where('userId', '==', userId));
    const snapshot = await getDocs(q);

    const deletePromises = snapshot.docs.map(doc => deleteDoc(doc.ref));
    await Promise.all(deletePromises);
  }

  /**
   * Get total balance across all accounts
   */
  async getTotalBalance(userId: string): Promise<number> {
    const accounts = await this.getByUserId(userId);
    return accounts.reduce((sum, account) => sum + account.balance, 0);
  }

  /**
   * Map Firestore data to Account model
   */
  private mapToAccount(id: string, data: any): Account {
    return {
      id,
      userId: data.userId,
      name: data.name,
      type: data.type,
      currency: data.currency,
      balance: data.balance,
      color: data.color,
      icon: data.icon,
      isDefault: data.isDefault || false,
      isSaving: data.isSaving || false,
      archived: data.archived || false,
      notes: data.notes,
      createdAt: data.createdAt?.toDate() || new Date(),
      updatedAt: data.updatedAt?.toDate() || new Date(),
    };
  }
}

// Singleton instance
export const accountRepository = new AccountRepository();
