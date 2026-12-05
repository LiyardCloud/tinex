import type { Account } from './account';
import type { Budget } from './budget';
import type { Category } from './category';
import type { ScheduledTransaction } from './scheduledTransaction';
import type { Tag } from './tag';
import type { Transaction } from './transaction';
import type { UserSettings } from './user-settings';
import type { Wishlist, WishlistItem } from './wishlist';

/**
 * Settings → Export backup: one JSON file with everything the user has. The format is the one `main` writes
 * (`version: '1'`, `exportedAt`, `userId`, `data.{transactions, accounts, …}`), so backups made before v2 restore;
 * v2 adds `app: 'tinex'`. Dates are ISO strings in the file.
 */
export interface BackupData {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  budgets: Budget[];
  wishlists: Wishlist[];
  wishlistItems: WishlistItem[];
  scheduledTransactions: ScheduledTransaction[];
  userSettings: UserSettings | null;
}

export const BACKUP_FORMAT_VERSION = '1';

export interface TinexBackup {
  /** Written by v2 exports; backups from `main` don't have it. */
  app?: 'tinex';
  version: string;
  exportedAt: string;
  userId: string;
  data: BackupData;
}

/** One document as read back from a backup file: JSON, so dates are strings and nothing is guaranteed. */
export type BackupRecord = Record<string, unknown>;

/** A backup file that passed the check (modules/settings `readBackup`), ready to restore. */
export interface RestorableBackup {
  exportedAt: string;
  data: Record<Exclude<keyof BackupData, 'userSettings'>, BackupRecord[]> & { userSettings: BackupRecord | null };
}
