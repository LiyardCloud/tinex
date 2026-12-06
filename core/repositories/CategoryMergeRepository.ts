import {
  collection,
  doc,
  getDocsFromServer,
  query,
  Timestamp,
  where,
  writeBatch,
  DocumentReference,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

/** Collections whose documents point to one category through `categoryId` and simply move to the target. */
const MOVED_COLLECTIONS = [
  FIREBASE_COLLECTIONS.TRANSACTIONS,
  FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS,
  FIREBASE_COLLECTIONS.WISHLIST_ITEMS,
] as const;

// Firestore allows 500 writes per batch
const BATCH_SIZE = 450;

export interface CategoryMergeResult {
  /** Documents re-pointed to the target, per collection. */
  moved: Record<string, number>;
  /** The source budget went to the target (it had none). */
  budgetMoved: boolean;
  /** The source budget was deleted (the target already has one). */
  budgetDropped: boolean;
}

export class CategoryMergeRepository {
  /**
   * Merge one category into another (C1, «Merge X into…»): its transactions, scheduled payments, wishlist items
   * and analytics presets move to `intoId`; its budget moves too when the target has no active budget, otherwise
   * it is deleted. The source category is deleted last, so an interrupted run never leaves documents pointing
   * to a missing category. Reads from the server only.
   */
  async mergeInto(userId: string, fromId: string, intoId: string): Promise<CategoryMergeResult> {
    if (!fromId || !intoId || fromId === intoId) throw new Error('Pick another category to merge into');

    const updates: { ref: DocumentReference; data: Record<string, unknown> }[] = [];
    const deletes: DocumentReference[] = [];
    const moved: Record<string, number> = {};
    const byUser = (name: string) => getDocsFromServer(query(collection(db, name), where('userId', '==', userId)));

    // `updatedAt` too: other devices pick up changed transactions by it (TNX-121).
    const now = Timestamp.now();
    for (const name of MOVED_COLLECTIONS) {
      const snapshot = await getDocsFromServer(
        query(collection(db, name), where('userId', '==', userId), where('categoryId', '==', fromId)),
      );
      for (const d of snapshot.docs) updates.push({ ref: d.ref, data: { categoryId: intoId, updatedAt: now } });
      moved[name] = snapshot.size;
    }

    const budgets = await byUser(FIREBASE_COLLECTIONS.BUDGETS);
    const source = budgets.docs.filter((d) => d.data().categoryId === fromId);
    const targetHasBudget = budgets.docs.some((d) => d.data().categoryId === intoId && d.data().isActive !== false);
    for (const d of source) {
      if (targetHasBudget) deletes.push(d.ref);
      else updates.push({ ref: d.ref, data: { categoryId: intoId } });
    }

    const presets = await byUser(FIREBASE_COLLECTIONS.ANALYTICS_PRESETS);
    for (const d of presets.docs) {
      const ids = (d.data().categoryIds as string[] | undefined) ?? [];
      if (!ids.includes(fromId)) continue;
      const remapped = Array.from(new Set(ids.map((id) => (id === fromId ? intoId : id))));
      updates.push({ ref: d.ref, data: { categoryIds: remapped } });
    }

    for (let i = 0; i < updates.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const u of updates.slice(i, i + BATCH_SIZE)) batch.update(u.ref, u.data);
      await batch.commit();
    }
    const finalDeletes = [...deletes, doc(db, FIREBASE_COLLECTIONS.CATEGORIES, fromId)];
    for (let i = 0; i < finalDeletes.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const ref of finalDeletes.slice(i, i + BATCH_SIZE)) batch.delete(ref);
      await batch.commit();
    }

    return {
      moved,
      budgetMoved: source.length > 0 && !targetHasBudget,
      budgetDropped: source.length > 0 && targetHasBudget,
    };
  }
}

export const categoryMergeRepository = new CategoryMergeRepository();
