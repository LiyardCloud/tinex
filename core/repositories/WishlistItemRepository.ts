import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';
import { WishlistItem, CreateWishlistItemInput, UpdateWishlistItemInput, WishStatus } from '@/core/models';

/**
 * Status fields written together (W1): the old app reads only `isConfirmed`, so it always follows `status`
 * (bought counts as confirmed there); `boughtAt` is set only while the item is bought.
 */
function statusFields(status: WishStatus, boughtAt: Date | null | undefined) {
  return {
    status,
    isConfirmed: status !== 'wish',
    boughtAt: status === 'bought' ? Timestamp.fromDate(boughtAt ?? new Date()) : null,
  };
}

class WishlistItemRepository {
  private collectionName = FIREBASE_COLLECTIONS.WISHLIST_ITEMS;

  async getByWishlistId(wishlistId: string): Promise<WishlistItem[]> {
    const q = query(
      collection(db, this.collectionName),
      where('wishlistId', '==', wishlistId),
      orderBy('amount', 'desc') // Sort by price, expensive first
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as WishlistItem));
  }

  async getByUserId(userId: string): Promise<WishlistItem[]> {
    const q = query(
      collection(db, this.collectionName),
      where('userId', '==', userId)
    );
    const snapshot = await getDocsFromServer(q);
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as WishlistItem));
  }

  async getById(id: string): Promise<WishlistItem | null> {
    const docRef = doc(db, this.collectionName, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return { id: docSnap.id, ...docSnap.data() } as WishlistItem;
  }

  async create(
    userId: string,
    wishlistId: string,
    input: CreateWishlistItemInput
  ): Promise<string> {
    const now = Timestamp.now();
    const itemData = {
      userId,
      wishlistId,
      name: input.name,
      amount: input.amount,
      currency: input.currency,
      categoryId: input.categoryId,
      ...statusFields(input.status ?? (input.isConfirmed ? 'confirmed' : 'wish'), input.boughtAt),
      ...(input.url ? { url: input.url } : {}),
      addedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const docRef = await addDoc(collection(db, this.collectionName), itemData);
    return docRef.id;
  }

  async update(id: string, input: UpdateWishlistItemInput): Promise<void> {
    const docRef = doc(db, this.collectionName, id);
    const { status, boughtAt, ...rest } = input;
    // Firestore rejects undefined values: only the fields that are set.
    const fields: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (status) Object.assign(fields, statusFields(status, boughtAt));
    await updateDoc(docRef, {
      ...fields,
      updatedAt: Timestamp.now(),
    });
  }

  async toggleConfirmed(id: string): Promise<void> {
    const item = await this.getById(id);
    if (!item) return;

    const docRef = doc(db, this.collectionName, id);
    await updateDoc(docRef, {
      isConfirmed: !item.isConfirmed,
      updatedAt: Timestamp.now(),
    });
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collectionName, id);
    await deleteDoc(docRef);
  }

  async deleteAllForWishlist(wishlistId: string): Promise<void> {
    const q = query(collection(db, this.collectionName), where('wishlistId', '==', wishlistId));
    const snapshot = await getDocs(q);

    const batch = writeBatch(db);
    snapshot.docs.forEach((document) => {
      batch.delete(document.ref);
    });

    await batch.commit();
  }

  async deleteAllForUser(userId: string): Promise<void> {
    const q = query(collection(db, this.collectionName), where('userId', '==', userId));
    const snapshot = await getDocs(q);

    const batch = writeBatch(db);
    snapshot.docs.forEach((document) => {
      batch.delete(document.ref);
    });

    await batch.commit();
  }
}

export const wishlistItemRepository = new WishlistItemRepository();
