import type { Currency, WishlistItem, WishStatus } from '@/core/models';
import { convertWith } from '@/shared/services/currencyService';
import { type FinanceData, round2 } from './data';

/**
 * Status of a stored item (W1). Items saved before v2 have only `isConfirmed`. v2 writes both; when they disagree
 * the old app changed `isConfirmed` later (it does not know `status`), so `isConfirmed` wins then.
 */
export function wishStatus(item: Partial<Pick<WishlistItem, 'status' | 'isConfirmed'>>): WishStatus {
  const legacy: WishStatus = item.isConfirmed ? 'confirmed' : 'wish';
  if (!item.status) return legacy;
  if (typeof item.isConfirmed === 'boolean' && (item.status !== 'wish') !== item.isConfirmed) return legacy;
  return item.status;
}

/** Confirmed wishes (money already promised, TNX-136) in `base`; bought and plain wishes do not count. */
export function confirmedWishes(data: Pick<FinanceData, 'rates' | 'wishlistItems'>, base: Currency): number {
  let sum = 0;
  for (const w of data.wishlistItems) {
    if (wishStatus(w) !== 'confirmed') continue;
    sum += convertWith(data.rates, Number(w.amount) || 0, w.currency, base);
  }
  return round2(sum);
}
