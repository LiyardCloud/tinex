// Maps the prototype's mock data (prototype/src/lib/mock/seed.ts) to the production Firestore models,
// so the emulator shows the same accounts, transactions and numbers as the prototype.
// Pure: no Firebase. Dates stay Date objects; index.ts converts them to Timestamps.
import type { MockData, Currency as ProtoCurrency } from '../../prototype/src/lib/mock/types';
import { RATES_TO_UAH } from '../../prototype/src/lib/rates';
import { SYSTEM_CATEGORIES } from '../../core/models/category';

export const TRANSFER_OUT_ID = 'cat-transfer-out';
export const TRANSFER_IN_ID = 'cat-transfer-in';
/** Production wishlist items need a category; the prototype has none. */
export const WISHLIST_CATEGORY_ID = 'cat-shopping';

export type Doc = Record<string, unknown> & { id: string };

export interface SeedDocs {
  accounts: Doc[];
  categories: Doc[];
  transactions: Doc[];
  budgets: Doc[];
  scheduledTransactions: Doc[];
  wishlists: Doc[];
  wishlistItems: Doc[];
  userSettings: Doc[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Rate from a currency to USD with the prototype's fixed rates (production stores the rate to USD on each transfer leg). */
const rateToUsd = (c: ProtoCurrency) => RATES_TO_UAH[c] / RATES_TO_UAH.USD;

export function toProduction(mock: MockData, userId: string, now: Date, appVersion: string): SeedDocs {
  const stamp = { userId, createdAt: now, updatedAt: now };
  const accountById = new Map(mock.accounts.map((a) => [a.id, a]));
  const currencyOf = (accountId: string) => {
    const a = accountById.get(accountId);
    if (!a) throw new Error(`Unknown account ${accountId}`);
    return a.currency;
  };

  const transactions: Doc[] = [];

  for (const t of mock.transactions) {
    transactions.push({
      id: t.id,
      ...stamp,
      accountId: t.accountId,
      amount: t.amount,
      currency: currencyOf(t.accountId),
      type: t.kind,
      categoryId: t.categoryId,
      description: t.name,
      date: new Date(t.date),
      tags: [],
      ...(t.importId ? { sourceName: 'monobank' } : {}),
    });
  }

  // A prototype transfer is one record; production keeps a Transfer Out / Transfer In pair linked by pairId.
  for (const tr of mock.transfers) {
    const from = accountById.get(tr.fromAccountId)!;
    const to = accountById.get(tr.toAccountId)!;
    const date = new Date(tr.date);
    transactions.push({
      id: `${tr.id}-out`,
      ...stamp,
      accountId: from.id,
      amount: tr.amountFrom,
      currency: from.currency,
      type: 'expense',
      categoryId: TRANSFER_OUT_ID,
      description: `To ${to.name}`,
      date,
      tags: [],
      ...(tr.fee ? { fee: tr.fee } : {}),
      exchangeRate: rateToUsd(from.currency),
      // Market rate of the day (target per 1 source), as the v2 transfer form saves it: losses count against it.
      marketRate: RATES_TO_UAH[from.currency] / RATES_TO_UAH[to.currency],
      pairId: tr.id,
    });
    transactions.push({
      id: `${tr.id}-in`,
      ...stamp,
      accountId: to.id,
      amount: tr.amountTo,
      currency: to.currency,
      type: 'income',
      categoryId: TRANSFER_IN_ID,
      description: `From ${from.name}`,
      date,
      tags: [],
      exchangeRate: rateToUsd(to.currency),
      pairId: tr.id,
    });
  }

  // Stored balance as TransactionRepository keeps it: every amount applied at once, future-dated ones too
  // (getAccountBalanceBreakdown subtracts them back for display); the fee is not applied.
  const balance = new Map(mock.accounts.map((a) => [a.id, a.initialBalance]));
  for (const t of transactions) {
    const sign = t.type === 'income' ? 1 : -1;
    balance.set(t.accountId as string, balance.get(t.accountId as string)! + sign * (t.amount as number));
  }

  const accounts: Doc[] = mock.accounts.map((a) => ({
    id: a.id,
    ...stamp,
    name: a.name,
    type: a.type === 'credit' ? 'credit_card' : a.type,
    currency: a.currency,
    balance: round2(balance.get(a.id)!),
    ...(a.color ? { color: a.color } : {}),
    isDefault: !!a.isDefault,
    isSaving: !!a.saving,
  }));

  const categories: Doc[] = [
    ...mock.categories.map((c) => ({
      id: c.id,
      ...stamp,
      name: c.name,
      type: c.kind,
      icon: c.icon,
      color: c.color,
      isDefault: false,
    })),
    { id: TRANSFER_OUT_ID, ...stamp, name: SYSTEM_CATEGORIES.TRANSFER_OUT, type: 'expense', icon: 'ArrowUpRight', color: '#6b7280', isDefault: true },
    { id: TRANSFER_IN_ID, ...stamp, name: SYSTEM_CATEGORIES.TRANSFER_IN, type: 'income', icon: 'ArrowDownLeft', color: '#6b7280', isDefault: true },
  ];

  // Budgets keep their own currency (v2 field); older production budgets without one count in the base currency.
  const budgetStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const budgets: Doc[] = mock.budgets.map((b) => ({
    id: b.id,
    ...stamp,
    categoryId: b.categoryId,
    amount: b.limit,
    currency: b.currency,
    period: b.period,
    startDate: budgetStart,
    alertThreshold: 80,
    isActive: true,
  }));

  const scheduledTransactions: Doc[] = mock.scheduled.map((s) => {
    const endDate = s.endDate ? new Date(s.endDate) : undefined;
    return {
      id: s.id,
      ...stamp,
      accountId: s.accountId,
      type: s.kind,
      amount: s.amount,
      currency: currencyOf(s.accountId),
      description: s.name,
      categoryId: s.categoryId,
      tags: [],
      nextDate: new Date(s.nextDate),
      recurrence: s.repeat,
      ...(endDate ? { endDate } : {}),
      isActive: !(endDate && endDate < now),
    };
  });

  // Created a minute apart in the prototype's order: the screen lists them oldest first.
  const wishlists: Doc[] = mock.wishlists.map((w, i) => ({
    id: w.id,
    ...stamp,
    createdAt: new Date(now.getTime() - (mock.wishlists.length - i) * 60_000),
    name: w.name,
    ...(w.description ? { description: w.description } : {}),
    icon: w.icon,
    color: w.color,
  }));

  // v2 status, plus the old app's `isConfirmed` (anything past "wish" counts as confirmed there) and category.
  const wishlistItems: Doc[] = mock.wishlists.flatMap((w) =>
    w.items.map((i) => ({
      id: i.id,
      ...stamp,
      wishlistId: w.id,
      name: i.name,
      amount: i.price,
      currency: i.currency,
      categoryId: WISHLIST_CATEGORY_ID,
      isConfirmed: i.status !== 'wish',
      status: i.status,
      ...(i.url ? { url: i.url } : {}),
      boughtAt: i.status === 'bought' && i.boughtAt ? new Date(i.boughtAt) : null,
      addedAt: now,
    })),
  );

  const userSettings: Doc[] = [{ id: userId, ...stamp, baseCurrency: 'UAH', seenVersion: appVersion }];

  return { accounts, categories, transactions, budgets, scheduledTransactions, wishlists, wishlistItems, userSettings };
}
