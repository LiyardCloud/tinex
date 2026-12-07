/**
 * Finance data: production models normalised once for the pure calculations in this module.
 * Screens never sum money themselves; they build `FinanceData` from the query hooks and call the functions
 * in `modules/finance` (ported from the approved prototype, prototype/src/lib/finance.ts).
 */
import type { Account, Budget, Category, Currency, ScheduledTransaction, Transaction, WishlistItem } from '@/core/models';
import { SYSTEM_CATEGORIES } from '@/core/models/category';
import { convertWith } from '@/shared/services/currencyService';
import { categoryIconName } from '@/lib/category-icons';
import type { Period } from '@/lib/period';

export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A scheduled payment is over when its end date has passed, or it is a one-off whose date has passed.
 * The old app switched such payments off (`isActive: false`); saving one with new dates sets it back on.
 */
export function scheduledOver(
  s: { endDate?: Date | string | number | { toDate: () => Date } | null; recurrence: string; nextDate: Date | string | number | { toDate: () => Date } },
  now: Date = new Date(),
): boolean {
  const t = now.getTime();
  return (!!s.endDate && toDate(s.endDate).getTime() < t) || (s.recurrence === 'once' && toDate(s.nextDate).getTime() < t);
}

/**
 * Firestore Timestamp, a Timestamp restored from the persisted cache (`{ seconds, nanoseconds }`: JSON keeps only
 * its fields), ISO string or Date → Date.
 */
export function toDate(value: Date | string | number | { toDate: () => Date } | { seconds: number; nanoseconds?: number } | undefined | null): Date {
  if (value instanceof Date) return value;
  if (value && typeof value === 'object') {
    if ('toDate' in value && typeof value.toDate === 'function') return value.toDate();
    if ('seconds' in value && typeof value.seconds === 'number') return new Date(value.seconds * 1000 + Math.round((value.nanoseconds ?? 0) / 1e6));
  }
  return new Date((value as string | number | undefined | null) ?? 0);
}

export const inSpan = (p: Period, d: Date) => d.getTime() >= p.start.getTime() && d.getTime() < p.end.getTime();

/** A plain income or expense (not a transfer leg), dates as Date. */
export interface FinanceTx extends Omit<Transaction, 'date' | 'createdAt' | 'type'> {
  type: 'income' | 'expense';
  date: Date;
  createdAt: Date;
}

/**
 * A transfer as one item, built from its Transfer Out / Transfer In pair (linked by `pairId`).
 * A leg without its partner (older data) still shows as a transfer with one side.
 */
export interface TransferView {
  id: string;
  date: Date;
  createdAt: Date;
  out?: Transaction;
  in?: Transaction;
  fromAccountId?: string;
  toAccountId?: string;
  /** Debited from the source account, in its currency. */
  amountFrom: number;
  /** Credited to the target account, in its currency. */
  amountTo: number;
  /** In the source currency; taken from the source account on top of `amountFrom`. */
  fee: number;
  /** Target currency per 1 unit of source at the time of the transfer (Transfer Out `marketRate`). */
  marketRate?: number;
}

/** Repeat options of v2 (S1): no daily. `daily` may still come from older documents and keeps working. */
export type Repeat = 'once' | 'weekly' | 'monthly' | 'yearly';

export interface FinanceScheduled {
  id: string;
  kind: 'income' | 'expense';
  name: string;
  amount: number;
  accountId: string;
  categoryId: string;
  nextDate: Date;
  repeat: Repeat | 'daily';
  endDate?: Date;
}

export interface FinanceBudget {
  id: string;
  categoryId: string;
  limit: number;
  currency: Currency;
  /** Calendar month or Monday-to-Sunday week (B1). Older day / year budgets count as their monthly share. */
  period: 'month' | 'week';
}

export type FinanceWish = Pick<WishlistItem, 'amount' | 'currency'> & Partial<Pick<WishlistItem, 'status' | 'isConfirmed' | 'wishlistId'>>;

export interface FinanceData {
  accounts: Account[];
  /** `icon` holds the v2 Lucide name (`categoryIconName`): stored `iconName`, or the old name / emoji mapped. */
  categories: Category[];
  /** Plain incomes and expenses, all of them (balances, feed). */
  transactions: FinanceTx[];
  /** The same without `excludeFromAnalytics` ones: totals, breakdowns, runway, budgets. */
  counted: FinanceTx[];
  transfers: TransferView[];
  budgets: FinanceBudget[];
  scheduled: FinanceScheduled[];
  /** Wishlist items (only price, currency and status are read): confirmed ones are money already promised (TNX-136). */
  wishlistItems: FinanceWish[];
  /** 1 USD = rates[currency]. */
  rates: Record<string, number>;
  /** Ids of the Transfer In / Transfer Out system categories: never shown in pickers, filters or budgets. */
  transferCategoryIds: Set<string>;
  accountById: Map<string, Account>;
}

/** Days of history that decide the order of accounts. */
export const ACCOUNT_USE_DAYS = 30;

/**
 * Accounts by use (TNX-135): most entries in the last 30 days first — transactions and transfer legs alike, future-
 * dated ones not counted; equal ones keep their order. Every list and picker shows accounts in this order.
 */
export function byAccountUse<T extends { id: string }>(
  accounts: T[],
  entries: { accountId: string; date: Parameters<typeof toDate>[0] }[],
  now: Date = new Date(),
): T[] {
  const to = now.getTime();
  const from = to - ACCOUNT_USE_DAYS * 86_400_000;
  const uses = new Map<string, number>();
  for (const e of entries) {
    const at = toDate(e.date).getTime();
    if (at >= from && at <= to) uses.set(e.accountId, (uses.get(e.accountId) ?? 0) + 1);
  }
  return accounts
    .map((a, i) => ({ a, i, n: uses.get(a.id) ?? 0 }))
    .sort((x, y) => y.n - x.n || x.i - y.i)
    .map((x) => x.a);
}

export interface FinanceInput {
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  budgets?: Budget[];
  scheduled?: ScheduledTransaction[];
  /** Wishlist items; without them confirmed wishes are not taken off Available (TNX-136). */
  wishlistItems?: FinanceWish[];
  /** Existing wishlists: items of a list that is gone (the old app deleted lists without their items) do not count,
   * as on the Wishlists screen. Without it every item counts. */
  wishlists?: { id: string }[];
  rates: Record<string, number>;
  /** Currency of budgets saved before they had one. */
  baseCurrency: Currency;
  /** «Today» for the account order and ended scheduled payments (tests); the clock by default. */
  now?: Date;
}

const DAYS_PER_MONTH = 365.25 / 12;
const TRANSFER_NAMES: string[] = [SYSTEM_CATEGORIES.TRANSFER_IN, SYSTEM_CATEGORIES.TRANSFER_OUT];

export const isTransferCategory = (c: Pick<Category, 'name'>) => TRANSFER_NAMES.includes(c.name);

/** Categories a person picks from: Transfer In / Out are bookkeeping for transfers, not a choice. */
export const pickableCategories = (categories: Category[]) => categories.filter((c) => !isTransferCategory(c));

/** Wishes whose list still exists (all of them when the lists are not known). */
function liveWishes(items: FinanceWish[], lists: { id: string }[] | undefined): FinanceWish[] {
  if (!lists) return items;
  const ids = new Set(lists.map((l) => l.id));
  return items.filter((i) => !!i.wishlistId && ids.has(i.wishlistId));
}

export function buildFinanceData(input: FinanceInput): FinanceData {
  const categories = input.categories.map((c) => ({ ...c, icon: categoryIconName(c) }));
  const transferCategoryIds = new Set(input.categories.filter(isTransferCategory).map((c) => c.id));
  const transactions: FinanceTx[] = [];
  const legs = new Map<string, { out?: Transaction; in?: Transaction }>();

  for (const t of input.transactions) {
    const isLeg = !!t.pairId || transferCategoryIds.has(t.categoryId);
    if (isLeg) {
      const key = t.pairId ?? t.id;
      const pair = legs.get(key) ?? {};
      if (t.type === 'expense') pair.out = t;
      else if (t.type === 'income') pair.in = t;
      legs.set(key, pair);
      continue;
    }
    // Legacy `type: 'transfer'` documents never changed a balance; they stay out of the numbers.
    if (t.type !== 'income' && t.type !== 'expense') continue;
    transactions.push({ ...t, type: t.type, date: toDate(t.date), createdAt: toDate(t.createdAt) });
  }

  const transfers: TransferView[] = [];
  for (const [id, pair] of legs) {
    const first = pair.out ?? pair.in!;
    transfers.push({
      id,
      date: toDate(first.date),
      createdAt: toDate(first.createdAt),
      out: pair.out,
      in: pair.in,
      fromAccountId: pair.out?.accountId,
      toAccountId: pair.in?.accountId,
      amountFrom: pair.out?.amount ?? 0,
      amountTo: pair.in?.amount ?? 0,
      fee: pair.out?.fee ?? 0,
      marketRate: pair.out?.marketRate,
    });
  }

  // A budget whose category was deleted counts nowhere: no screen can show, edit or delete it.
  const categoryIds = new Set(input.categories.map((c) => c.id));
  const budgets: FinanceBudget[] = (input.budgets ?? [])
    .filter((b) => b.isActive !== false && categoryIds.has(b.categoryId) && !transferCategoryIds.has(b.categoryId))
    .map((b) => {
      const period = b.period as string;
      const limit = period === 'day' ? b.amount * DAYS_PER_MONTH : period === 'year' ? b.amount / 12 : b.amount;
      return {
        id: b.id,
        categoryId: b.categoryId,
        limit: round2(limit),
        currency: b.currency ?? input.baseCurrency,
        period: period === 'week' ? 'week' : 'month',
      };
    });

  // Inactive payments count only when they are over (the old app switched ended ones off): they show under
  // «Ended» and never in a forecast. An inactive one that could still run (paused) stays out.
  const now = input.now ?? new Date();
  const scheduled: FinanceScheduled[] = (input.scheduled ?? [])
    .filter((s) => (s.isActive !== false || scheduledOver(s, now)) && (s.type === 'income' || s.type === 'expense'))
    .map((s) => ({
      id: s.id,
      kind: s.type as 'income' | 'expense',
      name: s.description,
      amount: s.amount,
      accountId: s.accountId,
      categoryId: s.categoryId,
      nextDate: toDate(s.nextDate),
      repeat: s.recurrence as FinanceScheduled['repeat'],
      ...(s.endDate ? { endDate: toDate(s.endDate) } : {}),
    }));

  // Most used first (TNX-135): lists, pickers and filters all read this order.
  const accounts = byAccountUse(input.accounts, input.transactions, now);
  return {
    accounts,
    categories,
    transactions,
    counted: transactions.filter((t) => !t.excludeFromAnalytics),
    transfers,
    budgets,
    scheduled,
    wishlistItems: liveWishes(input.wishlistItems ?? [], input.wishlists),
    rates: input.rates,
    transferCategoryIds,
    accountById: new Map(accounts.map((a) => [a.id, a])),
  };
}

/** Converts with the data's rates table. */
export const conv = (data: FinanceData, amount: number, from: string, to: string) => convertWith(data.rates, amount, from, to);

/** Currency of an account (base when the account is gone). */
export const currencyOf = (data: FinanceData, accountId: string | undefined, fallback: Currency): Currency =>
  (accountId && data.accountById.get(accountId)?.currency) || fallback;
