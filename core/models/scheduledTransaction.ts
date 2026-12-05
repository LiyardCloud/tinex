import { Currency } from './account';
import { TransactionType } from './transaction';

/** v2 repeat options (S1): no daily. Older documents may still hold `daily`; they are read as is, never migrated. */
export type RecurrenceType = 'once' | 'weekly' | 'monthly' | 'yearly';

/** Labels of stored values, older daily ones included. */
export const RECURRENCE_LABELS: Record<string, string> = {
  once:    'Once',
  daily:   'Daily',
  weekly:  'Weekly',
  monthly: 'Monthly',
  yearly:  'Yearly',
};

export interface ScheduledTransaction {
  id: string;
  userId: string;
  accountId: string;
  type: TransactionType;
  amount: number;
  currency: Currency;
  description: string;
  categoryId: string;
  tags: string[];
  fee?: number;
  // Scheduling
  nextDate: Date;
  recurrence: RecurrenceType;
  endDate?: Date;
  // Status
  isActive: boolean;
  /** Legacy v1 field (the old «run now» button). Kept only because model fields are never removed before the v2 release; v2 neither reads nor writes it. */
  lastExecutedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateScheduledTransactionInput {
  accountId: string;
  type: TransactionType;
  amount: number;
  description: string;
  categoryId: string;
  tags?: string[];
  fee?: number;
  nextDate: Date;
  recurrence: RecurrenceType;
  endDate?: Date;
}

export interface UpdateScheduledTransactionInput {
  id: string;
  accountId?: string;
  type?: TransactionType;
  amount?: number;
  description?: string;
  categoryId?: string;
  tags?: string[];
  fee?: number;
  nextDate?: Date;
  recurrence?: RecurrenceType;
  /** `null` removes the end date. */
  endDate?: Date | null;
  /** Currency of the amount: the account's, set again when the payment moves to another account. */
  currency?: Currency;
  isActive?: boolean;
  /** Legacy v1 field, see ScheduledTransaction. */
  lastExecutedAt?: Date;
}
