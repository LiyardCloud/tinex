import { isShopUrl, listCountLabel, toWishlistView, WISHLIST_DEFAULT_COLOR, WISHLIST_DEFAULT_ICON, wishCategoryId } from '@/modules/wishlists/logic';

describe('wishlists logic (W1)', () => {
  it('gives lists saved before v2 the default icon and colour', () => {
    expect(toWishlistView({ id: 'w', name: 'Old' })).toEqual({ id: 'w', name: 'Old', description: '', icon: WISHLIST_DEFAULT_ICON, color: WISHLIST_DEFAULT_COLOR });
    expect(toWishlistView({ id: 'w', name: 'New', description: 'd', icon: 'Plane', color: '#0ea5e9' })).toMatchObject({ icon: 'Plane', color: '#0ea5e9', description: 'd' });
  });

  it('writes the Shopping expense category on new wishes, else the first expense one', () => {
    const cats = [
      { id: 'in', name: 'Shopping', type: 'income' as const },
      { id: 'tr', name: 'Transfer Out', type: 'expense' as const },
      { id: 'food', name: 'Food', type: 'expense' as const },
      { id: 'shop', name: ' shopping ', type: 'expense' as const },
    ];
    expect(wishCategoryId(cats)).toBe('shop');
    expect(wishCategoryId(cats.filter((c) => c.id !== 'shop'))).toBe('food');
    expect(wishCategoryId([])).toBe('');
  });

  it('accepts an empty or http(s) shop link only', () => {
    expect(isShopUrl('')).toBe(true);
    expect(isShopUrl('https://shop.example/desk')).toBe(true);
    expect(isShopUrl('shop.example')).toBe(false);
  });

  it('labels a list by its open wishes', () => {
    expect(listCountLabel(0, 0)).toBe('Empty');
    expect(listCountLabel(0, 2)).toBe('All bought');
    expect(listCountLabel(1, 1)).toBe('1 wish');
    expect(listCountLabel(3, 4)).toBe('3 wishes');
  });
});
