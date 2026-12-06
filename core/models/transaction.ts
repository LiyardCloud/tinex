import { Currency } from './account';

export type TransactionType = 'income' | 'expense' | 'transfer';

export interface Transaction {
  id: string;
  userId: string;
  accountId: string; // Reference to account
  amount: number;
  currency: Currency; // Currency from the account
  type: TransactionType;
  categoryId: string;
  description: string;
  date: Date;
  tags: string[];
  sourceId?: string; // Reference to import source
  sourceName?: string; // Bank name or manual entry
  merchantName?: string;
  notes?: string;
  excludeFromAnalytics?: boolean; // If true, exclude from analytics calculations
  exchangeRate?: number; // Rate used at time of transfer (fromCurrency → toCurrency), stored on Transfer Out txn
  fee?: number; // Transaction fee in the same currency as the transaction
  pairId?: string; // Links Transfer Out ↔ Transfer In as a pair
  /** Market rate (target currency per 1 unit of source) when the transfer was made; Transfer Out only. No rate → no loss counted. */
  marketRate?: number;
  /** The statement import (`importBatches`) that added it; undoing the import deletes it. */
  importId?: string;
  /** The bank notification it was added from (TNX-131, `bankNotifications`); set only on auto-added transactions. */
  notificationId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTransactionInput {
  accountId: string;
  amount: number;
  type: TransactionType;
  categoryId: string;
  description: string;
  date: Date;
  tags?: string[];
  sourceName?: string;
  merchantName?: string;
  notes?: string;
  excludeFromAnalytics?: boolean;
  exchangeRate?: number; // Rate used at time of transfer
  fee?: number; // Transaction fee in the same currency
  /** Auto-added from a bank notification (server only). */
  notificationId?: string;
  pairId?: string; // Links Transfer Out ↔ Transfer In as a pair
  marketRate?: number; // Market rate at creation, Transfer Out only
  importId?: string; // Statement import that added it
}

export interface UpdateTransactionInput extends Partial<CreateTransactionInput> {
  id: string;
  currency?: Currency;
  exchangeRate?: number;
  fee?: number;
  pairId?: string;
}
