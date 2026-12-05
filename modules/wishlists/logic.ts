import type { Category, Wishlist } from '@/core/models';
import { isTransferCategory } from '@/modules/finance';

/** Icon and colour of a new list, and of lists saved before v2 (they have neither). */
export const WISHLIST_DEFAULT_ICON = 'Gift';
export const WISHLIST_DEFAULT_COLOR = '#ec4899';

/** A list as screens use it: icon and colour always set. */
export interface WishlistView {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
}

export function toWishlistView(w: Pick<Wishlist, 'id' | 'name' | 'description' | 'icon' | 'color'>): WishlistView {
  return {
    id: w.id,
    name: w.name,
    description: w.description ?? '',
    icon: w.icon || WISHLIST_DEFAULT_ICON,
    color: w.color || WISHLIST_DEFAULT_COLOR,
  };
}

/**
 * Category written on a new wish. v2 does not ask for one (W1 decision 01.12), but the old app requires
 * `categoryId` on every item, so a new item gets the user's «Shopping» expense category (one of the defaults
 * every account starts with), else the first expense category, else '' (no categories at all).
 */
export function wishCategoryId(categories: Pick<Category, 'id' | 'name' | 'type'>[]): string {
  const expense = categories.filter((c) => c.type === 'expense' && !isTransferCategory(c));
  return (expense.find((c) => c.name.trim().toLowerCase() === 'shopping') ?? expense[0])?.id ?? '';
}

/** A shop link is optional; when given it must look like an http(s) address. */
export const isShopUrl = (url: string) => !url.trim() || /^https?:\/\/\S+\.\S+/.test(url.trim());

/** «3 wishes», «1 wish», «All bought», «Empty» — the second line of a list row. */
export function listCountLabel(open: number, total: number): string {
  if (open === 0) return total ? 'All bought' : 'Empty';
  return `${open} ${open === 1 ? 'wish' : 'wishes'}`;
}
