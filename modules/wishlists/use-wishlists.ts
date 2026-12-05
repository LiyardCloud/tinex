'use client';

import { useMemo } from 'react';
import { useWishlistItemsQuery, useWishlistsQuery } from '@/hooks/data';
import { toDate, toWish, type WishView } from '@/modules/finance';
import { toWishlistView, type WishlistView } from './logic';

/**
 * Lists and their items for the wishlist screens (W1), read through hooks/data and mapped to view shapes:
 * older documents (no status / url / icon / colour) come out with defaults. Lists oldest first. `lists` is null until both load.
 */
export function useWishlists(): { lists: WishlistView[] | null; items: WishView[]; error: boolean; retry: () => void } {
  const lists = useWishlistsQuery();
  const items = useWishlistItemsQuery();
  // Oldest first, as in the prototype: a new list joins the end.
  const views = useMemo(
    () => (lists.data ? [...lists.data].sort((a, b) => toDate(a.createdAt).getTime() - toDate(b.createdAt).getTime()).map(toWishlistView) : null),
    [lists.data],
  );
  const wishes = useMemo(() => (items.data ?? []).map(toWish), [items.data]);
  const failed = lists.isError || items.isError;
  return {
    lists: views && items.data ? views : null,
    items: wishes,
    error: failed && !(views && items.data),
    retry: () => [lists, items].forEach((q) => q.isError && q.refetch()),
  };
}
