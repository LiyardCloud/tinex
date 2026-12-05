// Frozen copy of prototype/src/lib/mock/types.ts (tag prototype-v2-final): the shapes of the seed data.
export type Currency = "UAH" | "USD" | "EUR";

export const CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];

/** Prod account types (A1). Whether money counts as "available" is a separate `saving` flag (A1 decision 01.12). */
export type AccountType = "bank" | "cash" | "credit" | "investment" | "other";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currency: Currency;
  /** Balance before the first transaction in the seed. */
  initialBalance: number;
  color: string;
  /** Savings: kept out of the available balance, shown amber (prod "Mark saving"). */
  saving?: boolean;
  /** Preselected in Add. At most one. */
  isDefault?: boolean;
  /** Hidden from lists, pickers and balances; history stays (A1: archive instead of orphaning transactions). */
  archived?: boolean;
}

export type CategoryKind = "expense" | "income";

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  /** lucide-react icon name */
  icon: string;
  color: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  kind: CategoryKind;
  /** Always positive, in the account currency. */
  amount: number;
  name: string;
  categoryId: string;
  /** ISO date-time */
  date: string;
  /** Monotonic counter: keeps order stable when dates are equal. */
  seq: number;
  /** Set when the transaction came from a statement import (IM1): Undo removes the whole batch. */
  importId?: string;
}

export interface Transfer {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  /** Debited from the source account, in its currency. */
  amountFrom: number;
  /** Credited to the target account, in its currency. */
  amountTo: number;
  fee: number;
  date: string;
  seq: number;
}

export interface Budget {
  id: string;
  categoryId: string;
  limit: number;
  currency: Currency;
  /** Calendar month, or a Monday-to-Sunday week (B1 decision 01.12: no daily / yearly). */
  period: "month" | "week";
}

/**
 * W1 decisions 01.12: prod status kept (wish → Confirmed = "planning to buy soon"), plus Bought;
 * a shop link; no category (prod had one).
 */
export type WishStatus = "wish" | "confirmed" | "bought";

export interface WishlistItem {
  id: string;
  name: string;
  price: number;
  currency: Currency;
  status: WishStatus;
  url?: string;
  /** ISO date, set when marked Bought. */
  boughtAt?: string;
}

export interface Wishlist {
  id: string;
  name: string;
  description?: string;
  /** Lucide icon name and colour, like a category (W1 rev2). */
  icon: string;
  color: string;
  items: WishlistItem[];
}

/** S1 decision 01.12: no daily (prod had it), "once" kept. */
export type Repeat = "once" | "weekly" | "monthly" | "yearly";

/**
 * A planned payment. Forecast only (S1 decision 01.12): it never turns into a transaction by itself;
 * the real one comes by hand or by import. Occurrences are computed from `nextDate` forward.
 */
export interface ScheduledPayment {
  id: string;
  kind: CategoryKind;
  name: string;
  /** In the account currency. */
  amount: number;
  accountId: string;
  categoryId: string;
  /** ISO date of the first occurrence; later ones follow `repeat`. */
  nextDate: string;
  repeat: Repeat;
  /** ISO date: no occurrences after it. Only for repeating payments. */
  endDate?: string;
}

/** IM1 decision 01.12: Monobank CSV and Privat PDF only (Trustee PDF and HomeBank QIF dropped). */
export type ImportBank = "monobank" | "privat";

/** One statement import (IM1): shown in the history with Undo. Its transactions carry `importId`. */
export interface ImportBatch {
  id: string;
  bank: ImportBank;
  fileName: string;
  accountId: string;
  /** ISO date-time of the import. */
  date: string;
  /** Statement period, ISO dates. */
  from: string;
  to: string;
  imported: number;
  /** Rows that were already imported and were left out. */
  skipped: number;
}

export interface MockData {
  version: number;
  seededAt: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  transfers: Transfer[];
  budgets: Budget[];
  wishlists: Wishlist[];
  scheduled: ScheduledPayment[];
  imports: ImportBatch[];
  nextSeq: number;
}
