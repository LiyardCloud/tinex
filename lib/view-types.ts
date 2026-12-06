// Display shapes for the shared v2 components (components/tinex). Components only render them;
// the numbers come from modules/finance (TNX-88), which maps the production models to these shapes.
import type { AccountType, CategoryType, Currency } from "@/core/models";

export type { AccountType, CategoryType, Currency };

/** Fields of an account the shared components read. Production `Account` fits it as is. */
export interface AccountView {
  id: string;
  name: string;
  type: AccountType;
  currency: Currency;
  balance: number;
  color?: string;
  isSaving?: boolean;
  /** Hidden from pickers (TNX-88 adds the field to the model). */
  archived?: boolean;
}

/** Fields of a category the shared components read. Production `Category` fits it as is. */
export interface CategoryView {
  id: string;
  name: string;
  type: CategoryType;
  /** lucide-react icon name */
  icon: string;
  color: string;
}

/** One transaction or transfer row, already formatted by the caller. */
export interface TransactionRowData {
  id: string;
  /** ISO date-time; future rows are dimmed and marked pending. */
  date: string;
  title: string;
  /** Account and category names shown after the time ("09:00 · Mono · Groceries"). */
  meta: string[];
  /** Category colour; transfers use the neutral transfer colour. */
  color?: string;
  /** lucide icon name; transfers get the transfer icon. */
  icon?: string;
  isTransfer?: boolean;
  /** Signed amount as it hits the shown account (or base currency in mixed lists). */
  amount: number;
  currency: Currency;
  /** Transfer in a mixed list (not one account's view): sent amount unsigned, received under it when the currency differs. */
  received?: { amount: number; currency: Currency };
  /** Transfer rate against the market, in percent (negative = below market). */
  marketDeltaPct?: number;
  /** Added by itself from a bank notification (TNX-132): a bell before the meta line. */
  fromNotification?: boolean;
}

export interface DayGroupData {
  key: string;
  date: string;
  items: TransactionRowData[];
  total: number;
  currency: Currency;
}

export interface CategoryRowData {
  category: CategoryView;
  amount: number;
  previous: number;
  share: number;
  count: number;
}

export interface UpcomingItem {
  id: string;
  kind: "expense" | "income";
  name: string;
  date: string;
  amount: number;
  currency: Currency;
  categoryId: string;
  accountId: string;
  source: "scheduled" | "future";
}
