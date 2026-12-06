import {
  collection,
  addDoc,
  deleteDoc,
  query,
  where,
  getDocs,
  getDocsFromServer,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  ImportedTransaction,
  CreateImportedTransactionInput,
} from '../models/imported-transaction';

const COLLECTION_NAME = 'importedTransactions';

/**
 * Repository for managing imported transactions
 * Used for duplicate detection and tracking import history
 */
class ImportedTransactionRepository {
  /**
   * Create a new imported transaction record
   */
  async create(input: CreateImportedTransactionInput): Promise<string> {
    try {
      const docRef = await addDoc(collection(db, COLLECTION_NAME), {
        ...input,
        importDate: Timestamp.fromDate(input.importDate),
        createdAt: Timestamp.fromDate(new Date()),
      });
      return docRef.id;
    } catch (error) {
      console.error('Error creating imported transaction:', error);
      throw error;
    }
  }

  /**
   * Check if a transaction hash already exists for a user
   * Returns true if duplicate found
   */
  async isDuplicate(userId: string, hash: string, source: string): Promise<boolean> {
    try {
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId),
        where('hash', '==', hash),
        where('source', '==', source)
      );

      const snapshot = await getDocsFromServer(q);
      return !snapshot.empty;
    } catch (error) {
      console.error('Error checking duplicate:', error);
      throw error;
    }
  }

  /**
   * Get all imported transaction hashes for a user and source
   */
  async getImportedHashes(userId: string, source: string): Promise<Set<string>> {
    try {
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId),
        where('source', '==', source)
      );

      const snapshot = await getDocsFromServer(q);
      const hashes = new Set<string>();

      snapshot.forEach((doc) => {
        const data = doc.data();
        hashes.add(data.hash);
      });

      return hashes;
    } catch (error) {
      console.error('Error getting imported hashes:', error);
      throw error;
    }
  }

  /**
   * Hash → id of the transaction it created, for a user and source (the import review marks these rows
   * «Already imported» and names the account they sit in).
   */
  async getImportedMap(userId: string, source: string): Promise<Record<string, string>> {
    const snapshot = await getDocsFromServer(
      query(collection(db, COLLECTION_NAME), where('userId', '==', userId), where('source', '==', source))
    );
    const map: Record<string, string> = {};
    snapshot.forEach((d) => {
      const data = d.data();
      if (typeof data.hash === 'string') map[data.hash] = data.transactionId ?? '';
    });
    return map;
  }

  /**
   * Get all imported transactions for a user
   */
  async getByUserId(userId: string): Promise<ImportedTransaction[]> {
    try {
      const q = query(
        collection(db, COLLECTION_NAME),
        where('userId', '==', userId)
      );

      const snapshot = await getDocs(q);
      const transactions: ImportedTransaction[] = [];

      snapshot.forEach((doc) => {
        const data = doc.data();
        transactions.push({
          id: doc.id,
          userId: data.userId,
          transactionId: data.transactionId,
          hash: data.hash,
          source: data.source,
          importId: data.importId,
          importDate: data.importDate?.toDate() || new Date(),
          createdAt: data.createdAt?.toDate() || new Date(),
        });
      });

      return transactions;
    } catch (error) {
      console.error('Error getting imported transactions:', error);
      throw error;
    }
  }

  /**
   * Batch create imported transaction records
   */
  async createBatch(inputs: CreateImportedTransactionInput[]): Promise<void> {
    try {
      const promises = inputs.map((input) => this.create(input));
      await Promise.all(promises);
    } catch (error) {
      console.error('Error creating batch imported transactions:', error);
      throw error;
    }
  }

  /**
   * The importedTransactions records of a transaction (for deleting them with it). Filters by owner too: the
   * security rules only allow queries scoped to the signed-in user.
   */
  async refsForTransaction(userId: string, transactionId: string): Promise<DocumentReference[]> {
    const q = query(collection(db, COLLECTION_NAME), where('userId', '==', userId), where('transactionId', '==', transactionId));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.ref);
  }


  /**
   * Delete all imported transactions for a user
   */
  async deleteAllForUser(userId: string): Promise<void> {
    try {
      const q = query(collection(db, COLLECTION_NAME), where('userId', '==', userId));
      const snapshot = await getDocs(q);

      const deletePromises = snapshot.docs.map(doc => deleteDoc(doc.ref));
      await Promise.all(deletePromises);
    } catch (error) {
      console.error('Error deleting all imported transactions:', error);
      throw error;
    }
  }
}

export const importedTransactionRepository = new ImportedTransactionRepository();
