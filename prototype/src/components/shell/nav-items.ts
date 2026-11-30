import {
  ArrowLeftRight,
  CalendarClock,
  ChartPie,
  FileUp,
  Gift,
  House,
  type LucideIcon,
  PiggyBank,
  Settings,
  Shapes,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar (the rest go under "More"). */
  primary?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: t.nav.dashboard, icon: House, primary: true },
  { href: "/transactions", label: t.nav.transactions, icon: ArrowLeftRight, primary: true },
  { href: "/analytics", label: t.nav.analytics, icon: ChartPie, primary: true },
  { href: "/accounts", label: t.nav.accounts, icon: Wallet },
  { href: "/budgets", label: t.nav.budgets, icon: PiggyBank },
  { href: "/categories", label: t.nav.categories, icon: Shapes },
  { href: "/scheduled", label: t.nav.scheduled, icon: CalendarClock },
  { href: "/wishlists", label: t.nav.wishlists, icon: Gift },
  { href: "/import", label: t.nav.import, icon: FileUp },
  { href: "/settings", label: t.nav.settings, icon: Settings },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
