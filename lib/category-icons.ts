/**
 * Category icon names without the icon components (pure: modules/finance and tests use it).
 * Re-exported by lib/icons.ts, which maps the names to Lucide components.
 *
 * Two name sets live side by side while v2 shares production data with `main`:
 * - v2: `CATEGORY_ICON_NAMES` (46 Lucide names), stored in `Category.iconName`;
 * - prod: the 81 Lucide names of shared/config/icons.ts (or an emoji in older data), stored in `Category.icon`.
 * v2 screens read `categoryIconName(c)`; the v2 dialog writes both fields (`prodIconName` for `icon`).
 */

/** Icons offered for categories (C1): spending and income themes, no account / system icons. */
export const CATEGORY_ICON_NAMES = [
  "ShoppingCart", "Utensils", "Coffee", "Pizza", "Beer", "Wine", "House", "Zap", "Wifi", "Smartphone",
  "Bus", "Car", "Fuel", "TrainFront", "Plane", "Bike", "HeartPulse", "Pill", "Stethoscope", "Dumbbell",
  "ShoppingBag", "Shirt", "Scissors", "Sparkles", "Gem", "Sofa", "Hammer", "Package", "Clapperboard", "Music",
  "Gamepad2", "Book", "GraduationCap", "Baby", "Dog", "TreePine", "Umbrella", "Gift", "Repeat", "Receipt",
  "Briefcase", "Laptop", "Percent", "HandCoins", "TrendingUp", "PiggyBank",
] as const;

export type CategoryIconName = (typeof CATEGORY_ICON_NAMES)[number];

/** Icon of a category whose stored icon is unknown (neither a v2 nor a prod name, nor a known emoji). */
export const FALLBACK_CATEGORY_ICON: CategoryIconName = "Receipt";

/** Transfer In / Out (system categories, never in the picker). */
const TRANSFER_ICON = "ArrowLeftRight";

/**
 * Prod-only names (shared/config/icons.ts, not in the v2 set) → the closest v2 icon.
 * Every target is in `CATEGORY_ICON_NAMES`, so the picker shows it selected; transfers keep their own icon.
 */
export const LEGACY_ICON_MAP: Record<string, string> = {
  // money
  DollarSign: "HandCoins",
  Wallet: "HandCoins",
  CreditCard: "Receipt",
  Banknote: "HandCoins",
  Coins: "HandCoins",
  TrendingDown: "TrendingUp",
  BarChart3: "TrendingUp",
  LineChart: "TrendingUp",
  // work and places
  Building: "Briefcase",
  Building2: "Briefcase",
  Factory: "Briefcase",
  Store: "ShoppingBag",
  Warehouse: "Package",
  LandPlot: "House",
  // transport
  Truck: "Package",
  Train: "TrainFront",
  Ship: "Plane",
  // bills, tech, media
  FileText: "Receipt",
  Droplet: "Zap",
  Phone: "Smartphone",
  Tv: "Clapperboard",
  Monitor: "Laptop",
  Headphones: "Music",
  Film: "Clapperboard",
  Radio: "Music",
  // food
  UtensilsCrossed: "Utensils",
  Apple: "ShoppingCart",
  Salad: "Utensils",
  Sandwich: "Utensils",
  IceCream: "Coffee",
  // shopping, home
  Watch: "Gem",
  Glasses: "Gem",
  Home: "House",
  Wrench: "Hammer",
  PaintBucket: "Hammer",
  Palette: "Sparkles",
  Brush: "Sparkles",
  // nature, learning, health, goals
  Leaf: "TreePine",
  Flower2: "TreePine",
  BookOpen: "Book",
  Library: "Book",
  PenTool: "Book",
  Heart: "HeartPulse",
  Syringe: "Pill",
  Activity: "HeartPulse",
  Target: "PiggyBank",
  Trophy: "Gift",
  // system and «other»
  ArrowUpRight: TRANSFER_ICON,
  ArrowDownLeft: TRANSFER_ICON,
  Plus: "HandCoins",
  MoreHorizontal: FALLBACK_CATEGORY_ICON,
};

/** Common emoji of older documents → v2 icon (variation selector U+FE0F is ignored). */
export const EMOJI_ICON_MAP: Record<string, CategoryIconName> = {
  "🍔": "Utensils",
  "🍽": "Utensils",
  "🍕": "Pizza",
  "🛒": "ShoppingCart",
  "🚗": "Car",
  "🚕": "Car",
  "🚌": "Bus",
  "⛽": "Fuel",
  "✈": "Plane",
  "🏠": "House",
  "🏡": "House",
  "💊": "Pill",
  "🏥": "Stethoscope",
  "🎬": "Clapperboard",
  "🎮": "Gamepad2",
  "🎵": "Music",
  "☕": "Coffee",
  "🍺": "Beer",
  "🍷": "Wine",
  "🎁": "Gift",
  "💡": "Zap",
  "📱": "Smartphone",
  "💻": "Laptop",
  "👕": "Shirt",
  "🛍": "ShoppingBag",
  "📚": "Book",
  "🎓": "GraduationCap",
  "👶": "Baby",
  "🐶": "Dog",
  "💼": "Briefcase",
  "💰": "PiggyBank",
  "💵": "HandCoins",
  "💳": "Receipt",
  "📈": "TrendingUp",
};

/**
 * v2 names that the old app does not know → the prod name `main` renders instead (written to `Category.icon`).
 * The other v2 names exist in shared/config/icons.ts as they are.
 */
export const PROD_ICON_MAP: Record<string, string> = {
  Beer: "UtensilsCrossed",
  Wine: "UtensilsCrossed",
  House: "Home",
  TrainFront: "Train",
  HeartPulse: "Heart",
  Gem: "Watch",
  Sofa: "Home",
  Package: "Truck",
  Clapperboard: "Film",
  Book: "BookOpen",
  Baby: "Heart",
  Dog: "Heart",
  Umbrella: "FileText",
  Laptop: "Monitor",
  Percent: "Coins",
  HandCoins: "DollarSign",
};

/** Prod name for anything `prodIconName` cannot place. */
export const PROD_FALLBACK_ICON = "MoreHorizontal";

const V2_NAMES = new Set<string>([...CATEGORY_ICON_NAMES, TRANSFER_ICON]);

/**
 * The v2 icon name of a category: its `iconName` when it is a v2 name; else the stored `icon` mapped from the
 * old name set or an emoji; else `icon` itself when it already is a v2 name; else a neutral fallback.
 */
export function categoryIconName(c: { icon?: string | null; iconName?: string | null }): string {
  if (c.iconName && V2_NAMES.has(c.iconName)) return c.iconName;
  const icon = (c.icon ?? "").replace(/️/g, "").trim();
  if (!icon) return FALLBACK_CATEGORY_ICON;
  return LEGACY_ICON_MAP[icon] ?? EMOJI_ICON_MAP[icon] ?? (V2_NAMES.has(icon) ? icon : FALLBACK_CATEGORY_ICON);
}

/** The name written to `Category.icon` for a v2 icon, so `main` keeps showing something close. */
export function prodIconName(v2: string): string {
  if (PROD_ICON_MAP[v2]) return PROD_ICON_MAP[v2];
  return V2_NAMES.has(v2) && v2 !== TRANSFER_ICON ? v2 : PROD_FALLBACK_ICON;
}
