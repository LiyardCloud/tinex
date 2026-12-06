import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getCountFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  writeBatch,
  type WriteBatch,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
  QueryConstraint,
  deleteField,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Transaction, CreateTransactionInput, UpdateTransactionInput } from '@/core/models';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';
import { balanceDeltas } from './balance-deltas';
import { importedTransactionRepository } from './ImportedTransactionRepository';

export class TransactionRepository {
  private collectionName = FIREBASE_COLLECTIONS.TRANSACTIONS;

  /**
   * Create a new transaction. The document and its account balance change are written together in one batch
   * (`increment`), so a failed write leaves neither (TNX-119).
   */
  async create(userId: string, input: CreateTransactionInput, currency: string): Promise<string> {
    const [id] = await this.createMany(userId, [{ input, currency }]);
    return id;
  }

  /**
   * Creates several transactions (a transfer pair, an Undo) and their balance changes in one batch.
   * Resolves with the new ids in input order.
   */
  async createMany(userId: string, items: { input: CreateTransactionInput; currency: string }[]): Promise<string[]> {
    const batch = writeBatch(db);
    const now = Timestamp.fromDate(new Date());
    const ids = items.map(({ input, currency }) => {
      const ref = doc(collection(db, this.collectionName));
      batch.set(ref, this.toDocument(userId, input, currency, now));
      return ref.id;
    });
    this.addBalanceChanges(batch, balanceDeltas([], items.map((i) => i.input)), now);
    await batch.commit();
    return ids;
  }

  /** The Firestore document of a new transaction; optional fields only when they have values. */
  private toDocument(userId: string, input: CreateTransactionInput, currency: string, now: Timestamp) {
    const transaction: any = {
      userId,
      accountId: input.accountId,
      amount: input.amount,
      currency: currency,
      type: input.type,
      categoryId: input.categoryId,
      description: input.description,
      date: Timestamp.fromDate(input.date),
      tags: input.tags || [],
      createdAt: now,
      updatedAt: now,
    };

    if (input.sourceName) transaction.sourceName = input.sourceName;
    if (input.merchantName) transaction.merchantName = input.merchantName;
    if (input.notes) transaction.notes = input.notes;
    if (input.excludeFromAnalytics !== undefined) transaction.excludeFromAnalytics = input.excludeFromAnalytics;
    if (input.exchangeRate !== undefined) transaction.exchangeRate = input.exchangeRate;
    if (input.fee !== undefined) transaction.fee = input.fee;
    if (input.pairId !== undefined) transaction.pairId = input.pairId;
    if (input.marketRate !== undefined) transaction.marketRate = input.marketRate;
    if (input.importId) transaction.importId = input.importId;
    if (input.notificationId) transaction.notificationId = input.notificationId;
    return transaction;
  }

  /** Adds `increment` balance changes to a batch; no read of the account (no lost update between devices). */
  private addBalanceChanges(batch: WriteBatch, deltas: Map<string, number>, now: Timestamp): void {
    for (const [accountId, delta] of deltas) {
      batch.update(doc(db, FIREBASE_COLLECTIONS.ACCOUNTS, accountId), { balance: increment(delta), updatedAt: now });
    }
  }

  /**
   * Transactions as they are now, read by id (one read each); missing ids are left out. The rules answer a read of
   * a deleted document with permission-denied (there is no owner to check), so that counts as missing too.
   */
  private async readExisting(ids: string[]): Promise<Transaction[]> {
    const read = async (id: string): Promise<Transaction | null> => {
      try {
        const snap = await getDoc(doc(db, this.collectionName, id));
        return snap.exists() ? this.mapToTransaction(snap.id, snap.data()) : null;
      } catch (e) {
        if ((e as { code?: string }).code === 'permission-denied') return null;
        throw e;
      }
    };
    return (await Promise.all(ids.map(read))).filter((t): t is Transaction => t !== null);
  }

  /**
   * Get transaction by ID
   */
  async getById(id: string): Promise<Transaction | null> {
    const docSnap = await getDocs(query(collection(db, this.collectionName), where('__name__', '==', id)));

    if (docSnap.empty) return null;

    const data = docSnap.docs[0].data();
    return this.mapToTransaction(id, data);
  }

  /**
   * Get all transactions for a user
   */
  async getByUserId(
    userId: string,
    options?: {
      limitCount?: number;
      orderByField?: string;
      orderDirection?: 'asc' | 'desc';
    }
  ): Promise<Transaction[]> {
    const constraints: QueryConstraint[] = [where('userId', '==', userId)];

    if (options?.orderByField) {
      constraints.push(orderBy(options.orderByField, options.orderDirection || 'desc'));
    } else {
      constraints.push(orderBy('date', 'desc'));
    }

    if (options?.limitCount) {
      constraints.push(limit(options.limitCount));
    }

    const q = query(collection(db, this.collectionName), ...constraints);
    const querySnapshot = await getDocsFromServer(q);

    return querySnapshot.docs.map((doc) => this.mapToTransaction(doc.id, doc.data()));
  }

  /**
   * How many transactions the user has, counted on the server: one read per up to 1 000 (TNX-121 change check).
   */
  async countForUser(userId: string): Promise<number> {
    const snap = await getCountFromServer(query(collection(db, this.collectionName), where('userId', '==', userId)));
    return snap.data().count;
  }

  /**
   * Transactions created or edited after `since` (by their `updatedAt`), oldest change first. Costs one read per
   * document returned, one when none. Needs the composite index transactions(userId, updatedAt).
   */
  async getChangedSince(userId: string, since: Date): Promise<Transaction[]> {
    const q = query(
      collection(db, this.collectionName),
      where('userId', '==', userId),
      where('updatedAt', '>', Timestamp.fromDate(since)),
      orderBy('updatedAt', 'asc'),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => this.mapToTransaction(d.id, d.data()));
  }

  /**
   * Get transactions by account
   * Note: We need userId to comply with Firestore security rules
   */
  async getByAccountId(accountId: string, userId: string): Promise<Transaction[]> {
    try {
      const q = query(
        collection(db, this.collectionName),
        where('userId', '==', userId),
        where('accountId', '==', accountId),
        orderBy('date', 'desc')
      );

      const querySnapshot = await getDocs(q);
      return querySnapshot.docs.map((doc) => this.mapToTransaction(doc.id, doc.data()));
    } catch (error) {
      console.error('Error fetching transactions by account:', error);
      // If the compound query fails (missing index), try without orderBy
      try {
        const q = query(
          collection(db, this.collectionName),
          where('userId', '==', userId),
          where('accountId', '==', accountId)
        );

        const querySnapshot = await getDocs(q);
        const transactions = querySnapshot.docs.map((doc) => this.mapToTransaction(doc.id, doc.data()));

        // Sort in memory
        return transactions.sort((a, b) => b.date.getTime() - a.date.getTime());
      } catch (fallbackError) {
        console.error('Fallback query also failed:', fallbackError);
        return [];
      }
    }
  }

  /**
   * Get transactions by category
   */
  async getByCategoryId(userId: string, categoryId: string): Promise<Transaction[]> {
    const q = query(
      collection(db, this.collectionName),
      where('userId', '==', userId),
      where('categoryId', '==', categoryId),
      orderBy('date', 'desc')
    );

    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map((doc) => this.mapToTransaction(doc.id, doc.data()));
  }

  /**
   * Get transactions by date range
   */
  async getByDateRange(
    userId: string,
    startDate: Date,
    endDate: Date
  ): Promise<Transaction[]> {
    const q = query(
      collection(db, this.collectionName),
      where('userId', '==', userId),
      where('date', '>=', Timestamp.fromDate(startDate)),
      where('date', '<=', Timestamp.fromDate(endDate)),
      orderBy('date', 'desc')
    );

    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map((doc) => this.mapToTransaction(doc.id, doc.data()));
  }

  /** Update a transaction; see updateMany. */
  async update(input: UpdateTransactionInput): Promise<void> {
    await this.updateMany([input]);
  }

  /**
   * Updates transactions (one, or both legs of a transfer) in one batch with their balance changes: the old effect
   * is taken back from the old account and the new one applied to the new account, with `increment`.
   */
  async updateMany(inputs: UpdateTransactionInput[]): Promise<void> {
    const olds = await this.readExisting(inputs.map((i) => i.id));
    if (olds.length !== inputs.length) throw new Error('Transaction not found');
    const batch = writeBatch(db);
    const now = Timestamp.fromDate(new Date());
    const after = inputs.map((input, i) => {
      const { id, ...updateData } = input;
      // Strip undefined values — Firestore rejects them
      const updates: any = { updatedAt: now };
      for (const [k, v] of Object.entries(updateData)) {
        if (v !== undefined) updates[k] = v;
      }
      if (updateData.date) updates.date = Timestamp.fromDate(updateData.date);
      // Explicitly clear pairId / fee when they are given as undefined
      if ('pairId' in input && input.pairId === undefined) updates.pairId = deleteField();
      if ('fee' in input && input.fee === undefined) updates.fee = deleteField();
      batch.update(doc(db, this.collectionName, id), updates);
      const old = olds[i];
      return {
        accountId: updateData.accountId ?? old.accountId,
        type: updateData.type ?? old.type,
        amount: updateData.amount ?? old.amount,
      };
    });
    this.addBalanceChanges(batch, balanceDeltas(olds, after), now);
    await batch.commit();
  }

  /** Delete a transaction; see deleteMany. */
  async delete(id: string): Promise<void> {
    await this.deleteMany([id]);
  }

  /**
   * Deletes transactions (one, or a transfer pair), their importedTransactions records (the statement row can be
   * imported again) and their balance effect, in one batch. One already deleted (on another device) is skipped.
   */
  async deleteMany(ids: string[]): Promise<void> {
    const olds = await this.readExisting(ids);
    if (olds.length === 0) return;
    const records = await Promise.all(olds.map((t) => importedTransactionRepository.refsForTransaction(t.userId, t.id)));
    const batch = writeBatch(db);
    const now = Timestamp.fromDate(new Date());
    for (const t of olds) batch.delete(doc(db, this.collectionName, t.id));
    for (const ref of records.flat()) batch.delete(ref);
    this.addBalanceChanges(batch, balanceDeltas(olds, []), now);
    await batch.commit();
  }

  /**
   * Delete all transactions for a user
   */
  async deleteAllForUser(userId: string): Promise<void> {
    const q = query(collection(db, this.collectionName), where('userId', '==', userId));
    const snapshot = await getDocs(q);

    // Delete all transaction documents
    const deletePromises = snapshot.docs.map(doc => deleteDoc(doc.ref));
    await Promise.all(deletePromises);

    // Delete all associated imported transaction records
    await importedTransactionRepository.deleteAllForUser(userId);
  }

  /**
   * Get transaction statistics for a user
   */
  async getStats(userId: string, startDate: Date, endDate: Date) {
    const transactions = await this.getByDateRange(userId, startDate, endDate);

    const income = transactions
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);

    const expenses = transactions
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);

    return {
      income,
      expenses,
      balance: income - expenses,
      transactionCount: transactions.length,
    };
  }

  /**
   * Map Firestore data to Transaction model
   */
  private mapToTransaction(id: string, data: any): Transaction {
    return {
      id,
      userId: data.userId,
      accountId: data.accountId,
      amount: data.amount,
      currency: data.currency,
      type: data.type,
      categoryId: data.categoryId,
      description: data.description,
      date: data.date?.toDate() || new Date(),
      tags: data.tags || [],
      sourceId: data.sourceId,
      sourceName: data.sourceName,
      merchantName: data.merchantName,
      notes: data.notes,
      excludeFromAnalytics: data.excludeFromAnalytics,
      exchangeRate: data.exchangeRate,
      fee: data.fee,
      pairId: data.pairId,
      marketRate: data.marketRate,
      importId: data.importId,
      notificationId: data.notificationId,
      createdAt: data.createdAt?.toDate() || new Date(),
      updatedAt: data.updatedAt?.toDate() || new Date(),
    };
  }
}

// Singleton instance
export const transactionRepository = new TransactionRepository();
