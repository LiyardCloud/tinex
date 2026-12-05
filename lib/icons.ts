import {
  ArrowLeftRight,
  Baby,
  Beer,
  Bike,
  Book,
  Car,
  Dog,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gem,
  GraduationCap,
  HandCoins,
  Hammer,
  Music,
  Package,
  Pill,
  Pizza,
  Plane,
  Receipt,
  Scissors,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Stethoscope,
  TrainFront,
  TreePine,
  TrendingUp,
  Umbrella,
  Utensils,
  Wifi,
  Wine,
  Briefcase,
  Bus,
  Circle,
  Clapperboard,
  Coffee,
  CircleDollarSign,
  CreditCard,
  Landmark,
  Gift,
  HeartPulse,
  House,
  Laptop,
  LineChart,
  type LucideIcon,
  Percent,
  PiggyBank,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Wallet,
  Zap,
} from "lucide-react";
import type { AccountType, AccountView } from "./view-types";

/** One icon registry for categories and accounts (prod used emoji in places — TNX-54). */
export const ICONS: Record<string, LucideIcon> = {
  ArrowLeftRight,
  Baby,
  Beer,
  Bike,
  Book,
  Car,
  Dog,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gem,
  GraduationCap,
  HandCoins,
  Hammer,
  Music,
  Package,
  Pill,
  Pizza,
  Plane,
  Receipt,
  Scissors,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Stethoscope,
  TrainFront,
  TreePine,
  TrendingUp,
  Umbrella,
  Utensils,
  Wifi,
  Wine,
  Briefcase,
  Bus,
  Clapperboard,
  Coffee,
  CircleDollarSign,
  CreditCard,
  Landmark,
  Gift,
  HeartPulse,
  House,
  Laptop,
  LineChart,
  Percent,
  PiggyBank,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Wallet,
  Zap,
};

/** Icons offered for categories (C1): spending and income themes, no account / system icons. */
export const CATEGORY_ICON_NAMES = [
  "ShoppingCart", "Utensils", "Coffee", "Pizza", "Beer", "Wine", "House", "Zap", "Wifi", "Smartphone",
  "Bus", "Car", "Fuel", "TrainFront", "Plane", "Bike", "HeartPulse", "Pill", "Stethoscope", "Dumbbell",
  "ShoppingBag", "Shirt", "Scissors", "Sparkles", "Gem", "Sofa", "Hammer", "Package", "Clapperboard", "Music",
  "Gamepad2", "Book", "GraduationCap", "Baby", "Dog", "TreePine", "Umbrella", "Gift", "Repeat", "Receipt",
  "Briefcase", "Laptop", "Percent", "HandCoins", "TrendingUp", "PiggyBank",
] as const;

export const CATEGORY_COLORS = ["#22c55e", "#16a34a", "#65a30d", "#eab308", "#f97316", "#ef4444", "#f43f5e", "#ec4899", "#d946ef", "#8b5cf6", "#6366f1", "#2563eb", "#0ea5e9", "#14b8a6", "#64748b", "#a16207"];

export const iconByName = (name?: string): LucideIcon => (name && ICONS[name]) || Circle;

const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = {
  bank: Landmark,
  cash: Wallet,
  credit_card: CreditCard,
  investment: LineChart,
  savings: PiggyBank,
  other: CircleDollarSign,
};

export const ACCOUNT_TYPE_ICON = ACCOUNT_ICONS;

/** Savings get the piggy bank whatever their type (prod look). */
export const accountIcon = (a: Pick<AccountView, "type" | "isSaving">): LucideIcon =>
  a.isSaving && a.type !== "investment" ? PiggyBank : (ACCOUNT_ICONS[a.type] ?? CircleDollarSign);

/** Prod rule: savings accounts are always amber. */
/** Accounts without a colour get the neutral one. */
export const DEFAULT_ACCOUNT_COLOR = "#64748b";

export const accountColor = (a: Pick<AccountView, "color" | "isSaving">): string => (a.isSaving ? "#f59e0b" : a.color || DEFAULT_ACCOUNT_COLOR);

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  bank: "Bank",
  cash: "Cash",
  credit_card: "Credit card",
  investment: "Investment",
  savings: "Savings",
  other: "Other",
};
