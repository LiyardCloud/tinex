import type { Category, Currency } from '@/core/models';
import { periodLabel, periodOf, shiftPeriod, type Period } from '@/lib/period';
import type { DayGroupData, TransactionRowData } from '@/lib/view-types';
import {
  conv,
  currencyOf,
  type FeedItem,
  type FinanceData,
  type FinanceTx,
  groupByDay,
  round2,
  signedAmount,
  type TransferView,
} from '@/modules/finance';

/* ---------- filter state ---------- */

export type KindFilter = 'all' | 'expense' | 'income' | 'transfer';
export type PeriodPick = 'all' | 'week' | 'month' | 'lastMonth' | 'year';

export interface TxFilter {
  kind: KindFilter;
  period: PeriodPick;
  accountId?: string;
  categoryId?: string;
  query: string;
}

export const EMPTY_FILTER: TxFilter = { kind: 'all', period: 'all', query: '' };

export const PERIOD_PICKS: { id: PeriodPick; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'year', label: 'This year' },
];

const KINDS: KindFilter[] = ['expense', 'income', 'transfer'];

export function pickPeriod(p: PeriodPick, now: Date = new Date()): Period | undefined {
  if (p === 'week') return periodOf('week', now);
  if (p === 'month') return periodOf('month', now);
  if (p === 'lastMonth') return shiftPeriod(periodOf('month', now), -1);
  if (p === 'year') return periodOf('year', now);
  return undefined;
}

export const periodText = (p: PeriodPick, now: Date = new Date()) => {
  const per = pickPeriod(p, now);
  return per ? periodLabel(per) : 'All time';
};

/** `?kind=expense&cat=…&acc=…&period=month&q=…` → filter; unknown values fall back to «all». */
export function parseFilter(search: string): TxFilter {
  const q = new URLSearchParams(search);
  const kind = q.get('kind') as KindFilter | null;
  const period = q.get('period') as PeriodPick | null;
  return {
    kind: kind && KINDS.includes(kind) ? kind : 'all',
    period: period && PERIOD_PICKS.some((p) => p.id === period) ? period : 'all',
    accountId: q.get('acc') || undefined,
    categoryId: kind === 'transfer' ? undefined : q.get('cat') || undefined,
    query: q.get('q') ?? '',
  };
}

/** The filter as a query string (no «?»); defaults are left out, so the plain list has a clean URL. */
export function filterSearch(f: TxFilter): string {
  const q = new URLSearchParams();
  if (f.kind !== 'all') q.set('kind', f.kind);
  if (f.categoryId) q.set('cat', f.categoryId);
  if (f.accountId) q.set('acc', f.accountId);
  if (f.period !== 'all') q.set('period', f.period);
  if (f.query.trim()) q.set('q', f.query.trim());
  return q.toString();
}

export const isFiltered = (f: TxFilter) =>
  f.kind !== 'all' || f.period !== 'all' || !!f.accountId || !!f.categoryId || !!f.query.trim();

/** Feed filter of modules/finance for this list filter. */
export const feedFilterOf = (f: TxFilter, now: Date = new Date()) => ({
  kind: f.kind === 'all' ? undefined : f.kind,
  accountId: f.accountId,
  categoryId: f.categoryId,
  period: pickPeriod(f.period, now),
  query: f.query,
});

/* ---------- totals ---------- */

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

/* ---------- rows ---------- */

const accountName = (data: FinanceData, id?: string) => (id && data.accountById.get(id)?.name) || '';

/** Name of a transaction as the list shows it: its description, or the category when it has none. */
export function txTitle(data: FinanceData, tx: Pick<FinanceTx, 'description' | 'categoryId'>): string {
  return tx.description.trim() || data.categories.find((c) => c.id === tx.categoryId)?.name || 'Transaction';
}

/**
 * Rate got vs the market rate saved with the transfer, in percent. Null for one currency and for older transfers
 * saved without a market rate: their loss is unknown (AN1), today's rate would invent one.
 */
export function transferMarketDelta(data: FinanceData, tr: TransferView, base: Currency): number | null {
  const from = currencyOf(data, tr.fromAccountId, base);
  const to = currencyOf(data, tr.toAccountId, base);
  if (from === to || !tr.amountFrom || !tr.amountTo || !tr.marketRate) return null;
  const market = tr.amountFrom * tr.marketRate;
  return market ? ((tr.amountTo - market) / market) * 100 : null;
}

/**
 * One feed item as the row shows it. In one account's view amounts are as they hit that account;
 * in the mixed list a transaction shows in its own currency, a transfer its sent (and received) amount.
 */
export function rowOf(data: FinanceData, item: FeedItem, base: Currency, accountId?: string): TransactionRowData {
  const date = item.date.toISOString();
  if (item.type === 'tx') {
    const tx = item.tx;
    const cat = data.categories.find((c) => c.id === tx.categoryId);
    const meta = [...(accountId ? [] : [accountName(data, tx.accountId)]), ...(cat ? [cat.name] : [])].filter(Boolean);
    const s = signedAmount(data, item, base, accountId ?? tx.accountId);
    return { id: item.id, date, title: txTitle(data, tx), meta, color: cat?.color, icon: cat?.icon, amount: s.amount, currency: s.currency };
  }
  const tr = item.tr;
  const from = currencyOf(data, tr.fromAccountId, base);
  const to = currencyOf(data, tr.toAccountId, base);
  const delta = transferMarketDelta(data, tr, base);
  const common = {
    id: item.id,
    date,
    title: `${accountName(data, tr.fromAccountId) || '?'} → ${accountName(data, tr.toAccountId) || '?'}`,
    meta: ['Transfer'],
    isTransfer: true,
    ...(delta === null ? {} : { marketDeltaPct: delta }),
  };
  if (accountId) {
    const s = signedAmount(data, item, base, accountId);
    return { ...common, amount: s.amount, currency: s.currency };
  }
  return { ...common, amount: tr.amountFrom, currency: from, received: { amount: tr.amountTo, currency: to } };
}

/** Day cards of a feed with the day total (base currency, or the account's in its view). */
export function dayGroupsOf(data: FinanceData, feed: FeedItem[], base: Currency, accountId?: string): DayGroupData[] {
  return groupByDay(data, feed, base, accountId).map((g) => ({
    key: g.key,
    date: g.date.toISOString(),
    total: g.total,
    currency: g.currency,
    items: g.items.map((it) => rowOf(data, it, base, accountId)),
  }));
}

/** Feed item behind a row id, to open it in the edit dialog. */
export const feedItemById = (feed: FeedItem[], id: string) => feed.find((it) => it.id === id);
