export type Currency = "UAH" | "USD" | "EUR";

export const CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];

export type AccountType = "card" | "cash" | "savings" | "investment";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currency: Currency;
  /** Balance before the first transaction in the seed. */
  initialBalance: number;
  color: string;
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
  period: "month";
}

export interface WishlistItem {
  id: string;
  name: string;
  price: number;
  currency: Currency;
  done: boolean;
}

export interface Wishlist {
  id: string;
  name: string;
  items: WishlistItem[];
}

export type Repeat = "weekly" | "monthly" | "yearly";

export interface ScheduledPayment {
  id: string;
  kind: CategoryKind;
  name: string;
  amount: number;
  accountId: string;
  categoryId: string;
  /** ISO date of the next occurrence */
  nextDate: string;
  repeat: Repeat;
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
  nextSeq: number;
}
