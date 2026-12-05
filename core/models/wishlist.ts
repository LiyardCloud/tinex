import { Timestamp } from 'firebase/firestore';
import { Currency } from './account';

/**
 * Wish status (W1): wish → confirmed («planning to buy soon») → bought. Items saved before v2 have only
 * `isConfirmed`; v2 writes both (`isConfirmed = status !== 'wish'`) so the old app keeps reading them.
 */
export type WishStatus = 'wish' | 'confirmed' | 'bought';

export interface Wishlist {
  id: string;
  userId: string;
  name: string;
  description?: string;
  /** Lucide icon name (W1 rev2); missing on lists saved before v2. */
  icon?: string;
  /** Hex colour of the icon tile (W1 rev2); missing on lists saved before v2. */
  color?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CreateWishlistInput {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
}

export interface UpdateWishlistInput {
  name?: string;
  description?: string;
  icon?: string;
  color?: string;
}

export interface WishlistItem {
  id: string;
  wishlistId: string;
  userId: string;
  name: string;
  amount: number;
  currency: Currency;
  /** Kept for the old app (it requires one); v2 does not show it. */
  categoryId: string;
  /** Old app's flag; v2 keeps it equal to `status !== 'wish'`. */
  isConfirmed: boolean;
  /** v2 status; missing on items saved before v2 (read from `isConfirmed`). */
  status?: WishStatus;
  /** Shop link. */
  url?: string;
  /** When the item was marked Bought; null otherwise. */
  boughtAt?: Timestamp | null;
  addedAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CreateWishlistItemInput {
  name: string;
  amount: number;
  currency: Currency;
  categoryId: string;
  isConfirmed?: boolean;
  /** Wins over `isConfirmed` when set; `isConfirmed` is then written from it. */
  status?: WishStatus;
  url?: string;
  boughtAt?: Date | null;
}

export interface UpdateWishlistItemInput {
  name?: string;
  amount?: number;
  currency?: Currency;
  categoryId?: string;
  isConfirmed?: boolean;
  /** Sets `isConfirmed` too. */
  status?: WishStatus;
  /** Empty string clears the link. */
  url?: string;
  boughtAt?: Date | null;
  /** Moves the item to another list. */
  wishlistId?: string;
}
