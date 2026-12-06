import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  increment,
  query,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { CreateImportBatchInput, Currency, ImportBatch, TransactionType } from '@/core/models';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

/** One statement row as it is saved (the review has already picked name, kind and category). */
export interface ImportRowInput {
  date: Date;
  /** Name as the person left it in the review. */
  description: string;
  /** Name as the statement wrote it: the history rule finds the category by it next time. */
  merchantName: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId: string;
  /** Duplicate-detection hash from the parser. */
  hash: string;
}

export interface ImportStatementInput {
  batch: CreateImportBatchInput;
  /** Account currency: imported transactions are saved in it. */
  currency: Currency;
  /** Bank name written to `sourceName` of every transaction. */
  sourceName: string;
  rows: ImportRowInput[];
}

type Op = (b: ReturnType<typeof writeBatch>) => void;

// Firestore allows 500 writes per batch. A row is two writes (transaction + importedTransactions record),
// plus one balance update and the batch document: 200 rows stay well under the limit.
const ROWS_PER_COMMIT = 200;
const DELETES_PER_COMMIT = 400;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a transaction did to its account balance (income adds, expense takes); 0 for anything else. */
const effect = (type: TransactionType | string, amount: number) => (type === 'income' ? amount : type === 'expense' ? -amount : 0);

/**
 * Statement imports (IM1): writes a whole statement as one import and undoes it as a whole. Balances follow
 * TransactionRepository.create / delete (income adds, expense takes), applied with `increment` in the same
 * commit as the transactions they belong to, so a failed commit never leaves a balance out of step.
 */
export class ImportBatchRepository {
  private collectionName = FIREBASE_COLLECTIONS.IMPORT_BATCHES;

  async getByUserId(userId: string): Promise<ImportBatch[]> {
    const snap = await getDocsFromServer(query(collection(db, this.collectionName), where('userId', '==', userId)));
    return snap.docs.map((d) => this.map(d.id, d.data())).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /** Saves the import: batch document, transactions (with `importId`), their hashes, the account balance. */
  async importStatement(userId: string, input: ImportStatementInput): Promise<ImportBatch> {
    const now = new Date();
    const stamp = Timestamp.fromDate(now);
    const batchRef = doc(collection(db, this.collectionName));
    const txCol = collection(db, FIREBASE_COLLECTIONS.TRANSACTIONS);
    const recCol = collection(db, FIREBASE_COLLECTIONS.IMPORTED_TRANSACTIONS);
    const accountRef = doc(db, FIREBASE_COLLECTIONS.ACCOUNTS, input.batch.accountId);
    const { batch } = input;

    for (let i = 0; i < Math.max(input.rows.length, 1); i += ROWS_PER_COMMIT) {
      const commit = writeBatch(db);
      // The batch document goes with the first commit: whatever lands can be undone.
      if (i === 0) {
        commit.set(batchRef, {
          userId,
          accountId: batch.accountId,
          bank: batch.bank,
          fileName: batch.fileName,
          count: batch.count,
          skipped: batch.skipped,
          from: Timestamp.fromDate(batch.from),
          to: Timestamp.fromDate(batch.to),
          createdAt: stamp,
        });
      }
      let delta = 0;
      for (const r of input.rows.slice(i, i + ROWS_PER_COMMIT)) {
        const txRef = doc(txCol);
        commit.set(txRef, {
          userId,
          accountId: batch.accountId,
          amount: r.amount,
          currency: input.currency,
          type: r.type,
          categoryId: r.categoryId,
          description: r.description,
          merchantName: r.merchantName,
          sourceName: input.sourceName,
          importId: batchRef.id,
          date: Timestamp.fromDate(r.date),
          tags: [],
          createdAt: stamp,
          updatedAt: stamp,
        });
        commit.set(doc(recCol), {
          userId,
          transactionId: txRef.id,
          hash: r.hash,
          source: batch.bank,
          importId: batchRef.id,
          importDate: stamp,
          createdAt: stamp,
        });
        delta += effect(r.type, r.amount);
      }
      if (round2(delta) !== 0) commit.update(accountRef, { balance: increment(round2(delta)), updatedAt: stamp });
      await commit.commit();
    }

    return { id: batchRef.id, userId, ...batch, createdAt: now };
  }

  /**
   * Undo of an import: deletes its transactions as they are now (edits included), their importedTransactions
   * records (so the file can be imported again) and the batch document, and takes the transactions back out of
   * their account balances. Accounts deleted since are skipped (updating a missing document fails a commit).
   */
  async undo(userId: string, batchId: string): Promise<number> {
    const txs = await getDocs(
      query(collection(db, FIREBASE_COLLECTIONS.TRANSACTIONS), where('userId', '==', userId), where('importId', '==', batchId)),
    );
    const recs = await getDocs(
      query(collection(db, FIREBASE_COLLECTIONS.IMPORTED_TRANSACTIONS), where('userId', '==', userId), where('importId', '==', batchId)),
    );
    const accounts = await getDocs(query(collection(db, FIREBASE_COLLECTIONS.ACCOUNTS), where('userId', '==', userId)));
    const live = new Set(accounts.docs.map((d) => d.id));
    const stamp = Timestamp.fromDate(new Date());

    for (let i = 0; i < txs.docs.length; i += DELETES_PER_COMMIT) {
      const chunk = txs.docs.slice(i, i + DELETES_PER_COMMIT);
      const back = new Map<string, number>();
      for (const d of chunk) {
        const t = d.data();
        back.set(t.accountId, (back.get(t.accountId) ?? 0) - effect(t.type, Number(t.amount) || 0));
      }
      const ops: Op[] = chunk.map((d) => (b) => b.delete(d.ref));
      for (const [accountId, delta] of back) {
        if (!live.has(accountId) || round2(delta) === 0) continue;
        ops.push((b) => b.update(doc(db, FIREBASE_COLLECTIONS.ACCOUNTS, accountId), { balance: increment(round2(delta)), updatedAt: stamp }));
      }
      await this.commit(ops);
    }

    const refs: DocumentReference[] = [...recs.docs.map((d) => d.ref), doc(db, this.collectionName, batchId)];
    for (let i = 0; i < refs.length; i += DELETES_PER_COMMIT) await this.commit(refs.slice(i, i + DELETES_PER_COMMIT).map((r) => (b) => b.delete(r)));
    return txs.docs.length;
  }

  /** Removes every import batch of the user (Settings → Delete all transactions / Delete all data). Transactions stay. */
  async deleteAllForUser(userId: string): Promise<void> {
    const snap = await getDocs(query(collection(db, this.collectionName), where('userId', '==', userId)));
    for (let i = 0; i < snap.docs.length; i += DELETES_PER_COMMIT) {
      await this.commit(snap.docs.slice(i, i + DELETES_PER_COMMIT).map((d) => (b) => b.delete(d.ref)));
    }
  }

  private async commit(ops: Op[]): Promise<void> {
    const b = writeBatch(db);
    ops.forEach((op) => op(b));
    await b.commit();
  }

  private map(id: string, data: DocumentData): ImportBatch {
    const date = (v: unknown) => (v && typeof v === 'object' && 'toDate' in v ? (v as Timestamp).toDate() : new Date(0));
    return {
      id,
      userId: data.userId,
      accountId: data.accountId,
      bank: data.bank,
      fileName: data.fileName ?? '',
      count: data.count ?? 0,
      skipped: data.skipped ?? 0,
      from: date(data.from),
      to: date(data.to),
      createdAt: date(data.createdAt),
    };
  }
}

export const importBatchRepository = new ImportBatchRepository();
