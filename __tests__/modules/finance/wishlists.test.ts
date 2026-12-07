import { querySerializer } from '@/app/_providers/querySerializer';
import type { WishlistItem } from '@/core/models';
import { toWish, wishGroups, wishStatus, wishTotals, type WishView } from '@/modules/finance';

const RATES = { USD: 1, UAH: 40, EUR: 0.8 };
const T0 = new Date(2026, 0, 1);

/** A production-shaped item from before v2: categoryId and isConfirmed, no status / url / boughtAt. */
const old = (extra: Partial<WishlistItem> = {}) =>
  ({
    id: 'i1',
    wishlistId: 'w1',
    userId: 'u',
    name: 'Desk',
    amount: 420,
    currency: 'USD',
    categoryId: 'cat-shopping',
    isConfirmed: false,
    addedAt: T0,
    createdAt: T0,
    updatedAt: T0,
    ...extra,
  }) as unknown as WishlistItem;

const wish = (id: string, price: number, currency: WishView['currency'], status: WishView['status'], boughtAt: Date | null = null): WishView => ({
  id, wishlistId: 'w1', name: id, price, currency, status, url: '', boughtAt, categoryId: 'c',
});

describe('wishlist items (W1)', () => {
  it('reads the status of old items from isConfirmed', () => {
    expect(wishStatus({ isConfirmed: false })).toBe('wish');
    expect(wishStatus({ isConfirmed: true })).toBe('confirmed');
  });

  it('prefers status when it agrees with isConfirmed', () => {
    expect(wishStatus({ status: 'bought', isConfirmed: true })).toBe('bought');
    expect(wishStatus({ status: 'confirmed', isConfirmed: true })).toBe('confirmed');
    expect(wishStatus({ status: 'wish', isConfirmed: false })).toBe('wish');
  });

  it('follows isConfirmed when the old app changed it after v2 wrote a status', () => {
    expect(wishStatus({ status: 'confirmed', isConfirmed: false })).toBe('wish');
    expect(wishStatus({ status: 'bought', isConfirmed: false })).toBe('wish');
    expect(wishStatus({ status: 'wish', isConfirmed: true })).toBe('confirmed');
  });

  it('maps an old production item without errors', () => {
    expect(toWish(old({ isConfirmed: true }))).toEqual({
      id: 'i1', wishlistId: 'w1', name: 'Desk', price: 420, currency: 'USD', status: 'confirmed', url: '', boughtAt: null, categoryId: 'cat-shopping',
    });
  });

  it('maps a v2 item: url, bought date (Timestamp-like), boughtAt only while bought', () => {
    const at = new Date(2026, 10, 3);
    const bought = toWish(old({ status: 'bought', isConfirmed: true, url: 'https://x.io', boughtAt: { toDate: () => at } as never }));
    expect(bought).toMatchObject({ status: 'bought', url: 'https://x.io', boughtAt: at });
    expect(toWish(old({ status: 'wish', boughtAt: { toDate: () => at } as never })).boughtAt).toBeNull();
    // Bought without a date (older write): falls back to updatedAt.
    expect(toWish(old({ status: 'bought', isConfirmed: true })).boughtAt).toEqual(T0);
  });

  it('reads a bought date restored from the persisted cache (TNX-136: a Timestamp comes back as plain fields)', () => {
    const at = new Date(2026, 10, 3, 14, 30, 15, 250);
    const stored = { seconds: Math.floor(at.getTime() / 1000), nanoseconds: 250_000_000 };
    const restored = querySerializer.deserialize(querySerializer.serialize({ ...old({ status: 'bought', isConfirmed: true }), boughtAt: stored })) as never;
    expect(toWish(restored).boughtAt).toEqual(at);
  });

  it('groups Confirmed / Wishes / Bought with a total each, empty groups left out', () => {
    const items = [
      wish('cheap', 400, 'UAH', 'confirmed'),
      wish('dear', 20, 'USD', 'confirmed'),
      wish('b-old', 1, 'USD', 'bought', new Date(2026, 1, 1)),
      wish('b-new', 2, 'USD', 'bought', new Date(2026, 5, 1)),
    ];
    const g = wishGroups({ rates: RATES }, items, 'UAH');
    expect(g.map((x) => [x.status, x.items.map((i) => i.id), x.total])).toEqual([
      ['confirmed', ['dear', 'cheap'], 1200],
      ['bought', ['b-new', 'b-old'], 120],
    ]);
  });

  it('totals count bought apart from open wishes', () => {
    const t = wishTotals({ rates: RATES }, [wish('a', 10, 'USD', 'confirmed'), wish('b', 1, 'USD', 'bought')], 'UAH');
    expect(t).toMatchObject({ confirmed: 400, open: 400, bought: 40, count: 1 });
  });
});
