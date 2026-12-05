import {
  CATEGORY_ICON_NAMES,
  categoryIconName,
  EMOJI_ICON_MAP,
  FALLBACK_CATEGORY_ICON,
  LEGACY_ICON_MAP,
  PROD_FALLBACK_ICON,
  PROD_ICON_MAP,
  prodIconName,
} from '@/lib/category-icons';
import { ICONS } from '@/lib/icons';
import { ICON_OPTIONS } from '@/shared/config/icons';
import { DEFAULT_CATEGORIES } from '@/core/models';

const V2 = new Set<string>(CATEGORY_ICON_NAMES);
const PROD = new Set<string>(ICON_OPTIONS);

describe('categoryIconName (stored icon → v2 name)', () => {
  it('every prod icon name resolves to an icon v2 can draw; prod-only names have a mapping', () => {
    for (const name of ICON_OPTIONS) {
      const v2 = categoryIconName({ icon: name });
      expect(ICONS[v2]).toBeDefined();
      if (!V2.has(name)) expect(LEGACY_ICON_MAP[name]).toBeDefined();
    }
  });

  it('prod names that are also v2 names stay as they are', () => {
    for (const name of ICON_OPTIONS.filter((n) => V2.has(n))) expect(categoryIconName({ icon: name })).toBe(name);
  });

  it('maps the old defaults to their closest v2 icons', () => {
    const byName = Object.fromEntries(DEFAULT_CATEGORIES.map((c) => [c.name, categoryIconName(c)]));
    expect(byName).toMatchObject({
      Salary: 'HandCoins',
      'Delivery Food': 'Package',
      Bills: 'Receipt',
      Home: 'House',
      Entertainment: 'Clapperboard',
      Healthcare: 'HeartPulse',
      Education: 'Book',
      Other: FALLBACK_CATEGORY_ICON,
      'Transfer Out': 'ArrowLeftRight',
      'Transfer In': 'ArrowLeftRight',
      Products: 'ShoppingCart',
    });
  });

  it('prefers a known iconName over the stored icon', () => {
    expect(categoryIconName({ icon: 'Home', iconName: 'Sofa' })).toBe('Sofa');
  });

  it('ignores an unknown iconName and falls back to the icon', () => {
    expect(categoryIconName({ icon: 'Film', iconName: 'NotAnIcon' })).toBe('Clapperboard');
  });

  it('maps common emoji, with or without the variation selector', () => {
    expect(categoryIconName({ icon: '🍔' })).toBe('Utensils');
    expect(categoryIconName({ icon: '✈️' })).toBe('Plane');
    expect(categoryIconName({ icon: '✈' })).toBe('Plane');
    for (const v of Object.values(EMOJI_ICON_MAP)) expect(V2.has(v)).toBe(true);
  });

  it('unknown or empty → the neutral fallback', () => {
    expect(categoryIconName({ icon: '🦄' })).toBe(FALLBACK_CATEGORY_ICON);
    expect(categoryIconName({ icon: '' })).toBe(FALLBACK_CATEGORY_ICON);
    expect(categoryIconName({})).toBe(FALLBACK_CATEGORY_ICON);
  });

  it('every legacy mapping target is a v2 category icon (or the transfer icon)', () => {
    for (const v of Object.values(LEGACY_ICON_MAP)) expect(V2.has(v) || v === 'ArrowLeftRight').toBe(true);
  });
});

describe('prodIconName (v2 name → icon the old app renders)', () => {
  it('every v2 category icon gets a name the old app knows', () => {
    for (const n of CATEGORY_ICON_NAMES) expect(PROD.has(prodIconName(n))).toBe(true);
  });

  it('identity when the old app has the same icon; the reverse map only for the others', () => {
    for (const n of CATEGORY_ICON_NAMES) {
      if (PROD.has(n)) {
        expect(prodIconName(n)).toBe(n);
        expect(PROD_ICON_MAP[n]).toBeUndefined();
      } else expect(PROD_ICON_MAP[n]).toBeDefined();
    }
    expect(prodIconName('House')).toBe('Home');
    expect(prodIconName('HeartPulse')).toBe('Heart');
    expect(prodIconName('Clapperboard')).toBe('Film');
    expect(prodIconName('Book')).toBe('BookOpen');
    expect(prodIconName('TrainFront')).toBe('Train');
  });

  it('unknown → MoreHorizontal', () => {
    expect(prodIconName('Nope')).toBe(PROD_FALLBACK_ICON);
    expect(PROD.has(PROD_FALLBACK_ICON)).toBe(true);
  });

  it('a saved v2 choice reads back as the same v2 icon', () => {
    for (const n of CATEGORY_ICON_NAMES) expect(categoryIconName({ icon: prodIconName(n), iconName: n })).toBe(n);
  });
});
