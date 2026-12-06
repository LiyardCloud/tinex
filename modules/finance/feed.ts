import type { Category, Currency } from '@/core/models';
import { dayKey, type Period } from '@/lib/period';
import { conv, currencyOf, type FinanceData, type FinanceTx, inSpan, round2, type TransferView } from './data';

export type FeedItem =
  | { type: 'tx'; id: string; date: Date; createdAt: Date; tx: FinanceTx }
  | { type: 'transfer'; id: string; date: Date; createdAt: Date; tr: TransferView };

export interface FeedFilter {
  accountId?: string;
  period?: Period;
  kind?: 'expense' | 'income' | 'transfer';
  categoryId?: string;
  query?: string;
}

/** Newest first; equal date and time → the one created later first, so the order never jumps. */
export function sortFeed<T extends { date: Date; createdAt: Date; id: string }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      b.date.getTime() - a.date.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
}

export function buildFeed(data: FinanceData, f: FeedFilter = {}): FeedItem[] {
  const q = f.query?.trim().toLowerCase();
  const items: FeedItem[] = [];
  if (f.kind !== 'transfer') {
    for (const tx of data.transactions) {
      if (f.accountId && tx.accountId !== f.accountId) continue;
      if (f.kind && tx.type !== f.kind) continue;
      if (f.categoryId && tx.categoryId !== f.categoryId) continue;
      if (f.period && !inSpan(f.period, tx.date)) continue;
      if (q && !tx.description.toLowerCase().includes(q) && !(tx.merchantName ?? '').toLowerCase().includes(q)) continue;
      items.push({ type: 'tx', id: tx.id, date: tx.date, createdAt: tx.createdAt, tx });
    }
  }
  if ((!f.kind || f.kind === 'transfer') && !f.categoryId) {
    for (const tr of data.transfers) {
      if (f.accountId && tr.fromAccountId !== f.accountId && tr.toAccountId !== f.accountId) continue;
      if (f.period && !inSpan(f.period, tr.date)) continue;
      if (q && !'transfer'.includes(q)) continue;
      items.push({ type: 'transfer', id: tr.id, date: tr.date, createdAt: tr.createdAt, tr });
    }
  }
  return sortFeed(items);
}

/**
 * Signed effect of an item. With an account: in that account's currency, transfers included.
 * Without: in base currency, transfers count as 0 (money only moved), except the fee.
 */
export function signedAmount(data: FinanceData, item: FeedItem, base: Currency, accountId?: string): { amount: number; currency: Currency } {
  if (item.type === 'tx') {
    const cur = currencyOf(data, item.tx.accountId, base);
    const v = item.tx.type === 'income' ? item.tx.amount : -item.tx.amount;
    return accountId ? { amount: v, currency: cur } : { amount: conv(data, v, cur, base), currency: base };
  }
  const tr = item.tr;
  if (accountId) {
    const cur = currencyOf(data, accountId, base);
    if (tr.fromAccountId === accountId) return { amount: -(tr.amountFrom + tr.fee), currency: cur };
    if (tr.toAccountId === accountId) return { amount: tr.amountTo, currency: cur };
    return { amount: 0, currency: cur };
  }
  return { amount: -conv(data, tr.fee, currencyOf(data, tr.fromAccountId, base), base), currency: base };
}

export interface DayGroup {
  key: string;
  date: Date;
  items: FeedItem[];
  total: number;
  currency: Currency;
}

/** Groups an already sorted feed by local day. Order inside a day is kept as is. */
export function groupByDay(data: FinanceData, feed: FeedItem[], base: Currency, accountId?: string): DayGroup[] {
  const groups: DayGroup[] = [];
  const currency = accountId ? currencyOf(data, accountId, base) : base;
  for (const item of feed) {
    const key = dayKey(item.date);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, date: item.date, items: [], total: 0, currency };
      groups.push(g);
    }
    g.items.push(item);
    g.total = round2(g.total + signedAmount(data, item, base, accountId).amount);
  }
  return groups;
}

/**
 * The transfer as the two sides a person sees: «You send» from the source account, «They receive» on the
 * target. `rate` is the rate actually got (target per 1 source), null for one-sided or zero amounts.
 */
export function transferSides(data: FinanceData, tr: TransferView, base: Currency) {
  const fromCurrency = currencyOf(data, tr.fromAccountId, base);
  const toCurrency = currencyOf(data, tr.toAccountId, base);
  return {
    send: { accountId: tr.fromAccountId, amount: tr.amountFrom, fee: tr.fee, currency: fromCurrency },
    receive: { accountId: tr.toAccountId, amount: tr.amountTo, currency: toCurrency },
    rate: tr.out && tr.in && tr.amountFrom > 0 ? tr.amountTo / tr.amountFrom : null,
  };
}

export interface FeedTotals {
  income: number;
  expense: number;
  count: number;
  byCategory: { category: Category; amount: number; count: number }[];
}

/** Income, spending and per-category spending of a feed, in base currency. Transfers only count as items. */
export function feedTotals(data: FinanceData, feed: FeedItem[], base: Currency): FeedTotals {
  let income = 0;
  let expense = 0;
  const cat = new Map<string, { amount: number; count: number }>();
  for (const it of feed) {
    if (it.type !== 'tx') continue;
    const v = conv(data, it.tx.amount, currencyOf(data, it.tx.accountId, base), base);
    if (it.tx.type === 'income') income += v;
    else {
      expense += v;
      const c = cat.get(it.tx.categoryId) ?? { amount: 0, count: 0 };
      cat.set(it.tx.categoryId, { amount: c.amount + v, count: c.count + 1 });
    }
  }
  const byCategory = [...cat.entries()]
    .map(([id, c]) => ({ category: data.categories.find((x) => x.id === id), amount: round2(c.amount), count: c.count }))
    .filter((r): r is FeedTotals['byCategory'][number] => !!r.category)
    .sort((a, b) => b.amount - a.amount);
  return { income: round2(income), expense: round2(expense), count: feed.length, byCategory };
}
