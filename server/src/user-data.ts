import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

/**
 * The only way handlers touch user data. firebase-admin bypasses firestore.rules, so this layer does what the rules
 * do for the app: every query is filtered by the caller's uid, a document of another user reads as missing, and
 * writes cannot set or change `userId`. Collections outside the list are refused.
 */
export const USER_COLLECTIONS = [
  FIREBASE_COLLECTIONS.ACCOUNTS,
  FIREBASE_COLLECTIONS.TRANSACTIONS,
  FIREBASE_COLLECTIONS.CATEGORIES,
  FIREBASE_COLLECTIONS.BUDGETS,
  FIREBASE_COLLECTIONS.TAGS,
  FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS,
  FIREBASE_COLLECTIONS.WISHLISTS,
  FIREBASE_COLLECTIONS.WISHLIST_ITEMS,
  FIREBASE_COLLECTIONS.IMPORT_BATCHES,
  FIREBASE_COLLECTIONS.IMPORTED_TRANSACTIONS,
  FIREBASE_COLLECTIONS.ANALYTICS_PRESETS,
] as const;
export type UserCollection = (typeof USER_COLLECTIONS)[number];

export type Doc = DocumentData & { id: string };

export class UserData {
  constructor(
    private readonly db: Firestore,
    readonly uid: string,
  ) {
    if (!uid) throw new Error('UserData needs a uid');
  }

  private col(name: UserCollection) {
    if (!(USER_COLLECTIONS as readonly string[]).includes(name)) throw new Error(`Not a user collection: ${name}`);
    return this.db.collection(name);
  }

  /** The caller's documents of a collection. */
  async list(name: UserCollection, limit = 1000): Promise<Doc[]> {
    const snap = await this.col(name).where('userId', '==', this.uid).limit(limit).get();
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  }

  /** One document, or null when it does not exist or belongs to someone else (no difference is visible). */
  async get(name: UserCollection, id: string): Promise<Doc | null> {
    const snap = await this.col(name).doc(id).get();
    const data = snap.data();
    if (!data || data.userId !== this.uid) return null;
    return { ...data, id: snap.id };
  }

  /** Creates a document owned by the caller; a `userId` or `id` in `data` is ignored. */
  async create(name: UserCollection, data: DocumentData): Promise<string> {
    const ref = this.col(name).doc();
    await ref.create({ ...strip(data), userId: this.uid });
    return ref.id;
  }

  /** Merges fields into the caller's document; false when it is missing or someone else's. `userId` cannot change. */
  async update(name: UserCollection, id: string, patch: DocumentData): Promise<boolean> {
    const ref = this.col(name).doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.data()?.userId !== this.uid) return false;
      tx.update(ref, strip(patch));
      return true;
    });
  }

  /** Deletes the caller's document; false when it is missing or someone else's. */
  async delete(name: UserCollection, id: string): Promise<boolean> {
    const ref = this.col(name).doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.data()?.userId !== this.uid) return false;
      tx.delete(ref);
      return true;
    });
  }
}

function strip(data: DocumentData): DocumentData {
  const { userId: _userId, id: _id, ...rest } = data;
  void _userId;
  void _id;
  return rest;
}
