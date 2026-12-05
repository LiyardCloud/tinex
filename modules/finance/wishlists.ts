import type { Currency } from '@/core/models';
import { convertWith } from '@/shared/services/currencyService';
import { type FinanceData, round2 } from './data';
import { runwayForecast } from './runway';

/** Wish status (W1): wish → confirmed («planning to buy soon») → bought. Production items have only `isConfirmed` until the wishlist epic. */
export type WishStatus = 'wish' | 'confirmed' | 'bought';

export interface WishItem {
  price: number;
  currency: Currency;
  status: WishStatus;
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
