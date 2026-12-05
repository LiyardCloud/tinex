import type { Currency, WishlistItem, WishStatus } from '@/core/models';
import { convertWith } from '@/shared/services/currencyService';
import { type FinanceData, round2, toDate } from './data';
import { runwayForecast } from './runway';

export type { WishStatus };

export interface WishItem {
  price: number;
  currency: Currency;
  status: WishStatus;
}

/** A wishlist item as screens use it: price instead of `amount`, a resolved status, dates as Date. */
export interface WishView extends WishItem {
  id: string;
  wishlistId: string;
  name: string;
  /** Shop link, or '' when there is none. */
  url: string;
  /** Set only for bought items. */
  boughtAt: Date | null;
  categoryId: string;
}

/**
 * Status of a stored item (W1). Items saved before v2 have only `isConfirmed`. v2 writes both; when they disagree
 * the old app changed `isConfirmed` later (it does not know `status`), so `isConfirmed` wins then.
 */
export function wishStatus(item: Pick<WishlistItem, 'status' | 'isConfirmed'>): WishStatus {
  const legacy: WishStatus = item.isConfirmed ? 'confirmed' : 'wish';
  if (!item.status) return legacy;
  if (typeof item.isConfirmed === 'boolean' && (item.status !== 'wish') !== item.isConfirmed) return legacy;
  return item.status;
}

/** Stored item → WishView. Tolerates older documents (no status / url / boughtAt). */
export function toWish(item: WishlistItem): WishView {
  const status = wishStatus(item);
  return {
    id: item.id,
    wishlistId: item.wishlistId,
    name: item.name,
    price: Number(item.amount) || 0,
    currency: item.currency,
    status,
    url: item.url ?? '',
    boughtAt: status === 'bought' ? toDate(item.boughtAt ?? item.updatedAt) : null,
    categoryId: item.categoryId ?? '',
  };
}

export const WISH_GROUPS: { status: WishStatus; title: string }[] = [
  { status: 'confirmed', title: 'Confirmed' },
  { status: 'wish', title: 'Wishes' },
  { status: 'bought', title: 'Bought' },
];

/**
 * Confirmed / Wishes / Bought groups with a total each in the base currency (W1); empty groups are left out.
 * Confirmed and Wishes by price (most expensive first), Bought newest first.
 */
export function wishGroups(data: Pick<FinanceData, 'rates'>, items: WishView[], base: Currency) {
  const inBase = (i: WishView) => convertWith(data.rates, i.price, i.currency, base);
  return WISH_GROUPS.map(({ status, title }) => {
    const list = items
      .filter((i) => i.status === status)
      .sort((a, b) => (status === 'bought' ? (b.boughtAt?.getTime() ?? 0) - (a.boughtAt?.getTime() ?? 0) : inBase(b) - inBase(a)));
    return { status, title, items: list, total: round2(list.reduce((a, i) => a + inBase(i), 0)) };
  }).filter((g) => g.items.length > 0);
}

/** Sums of a set of wishlist items in the base currency (W1). Bought items count only in `bought`. */
export function wishTotals(data: Pick<FinanceData, 'rates'>, items: WishItem[], base: Currency) {
  const sum = (s: WishStatus) =>
    round2(items.filter((i) => i.status === s).reduce((a, i) => a + convertWith(data.rates, i.price, i.currency, base), 0));
  const confirmed = sum('confirmed');
  const wish = sum('wish');
  return { confirmed, wish, open: round2(confirmed + wish), bought: sum('bought'), count: items.filter((i) => i.status !== 'bought').length };
}

/**
 * Runway if you spend `amount` today (W1): the same Runway as Home — Available, the spend of the last 3 full
 * months, no income. null when there is no spend to measure.
 */
export function wishRunway(data: FinanceData, base: Currency, amount: number, now: Date = new Date()) {
  const r = runwayForecast(data, base, now);
  const burn = r.current.burn;
  if (!Number.isFinite(r.current.months) || burn <= 0) return null;
  const capital = Math.max(r.liquid, 0);
  return { before: r.current.months, after: Math.max(0, (capital - amount) / burn), short: amount > capital };
}
