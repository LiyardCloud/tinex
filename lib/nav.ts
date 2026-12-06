import {
  ArrowLeftRight,
  CalendarClock,
  ChartPie,
  FileUp,
  Gift,
  House,
  type LucideIcon,
  PiggyBank,
  Repeat,
  Settings,
  Shapes,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the bottom bar and the More sheet. */
  short?: string;
  icon: LucideIcon;
}

export interface NavGroup {
  /** No title = the top block (Home, Transactions, Analytics). */
  title?: string;
  items: NavItem[];
}

/**
 * Prototype G1 (01.12): Money / Plan / Tools groups in the sidebar and in More.
 * Home is «/» (signed-out visitors are sent to /welcome).
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { href: "/", label: t.nav.dashboard, icon: House },
      { href: "/transactions", label: t.nav.transactions, icon: ArrowLeftRight },
      { href: "/analytics", label: t.nav.analytics, icon: ChartPie },
    ],
  },
  {
    title: t.nav.groups.money,
    items: [
      { href: "/accounts", label: t.nav.accounts, icon: Wallet },
      { href: "/budgets", label: t.nav.budgets, icon: PiggyBank },
      { href: "/scheduled", label: t.nav.scheduled, icon: CalendarClock },
      { href: "/analytics/transfers", label: t.nav.transferAnalytics, short: t.nav.transfers, icon: Repeat },
    ],
  },
  {
    title: t.nav.groups.plan,
    items: [
      { href: "/wishlists", label: t.nav.wishlists, icon: Gift },
      { href: "/categories", label: t.nav.categories, icon: Shapes },
    ],
  },
  {
    title: t.nav.groups.tools,
    items: [
      { href: "/import", label: t.nav.import, icon: FileUp },
      { href: "/settings", label: t.nav.settings, icon: Settings },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export const HOME_HREF = NAV_ITEMS[0].href;

/** Bottom bar on phones; the + sits between the 2nd and 3rd tab, More is last. */
export const MOBILE_TABS = ["/", "/transactions", "/analytics"];

/** Pages without the app chrome that a signed-out visitor may stay on (the consent screen asks to sign in itself). */
export const BARE_PATHS = ["/welcome", "/auth", "/connect"];

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The most specific nav item for the path: /analytics/transfers lights Transfer analytics, not Analytics too. */
export function activeHref(pathname: string): string | undefined {
  return NAV_ITEMS.filter((i) => matches(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

export function isActive(pathname: string, href: string) {
  return activeHref(pathname) === href;
}

/** The N key that opens the add dialog: the physical key on any layout (Ukrainian «т», Russian «т»), or a typed «n». */
export const isAddKey = (e: Pick<KeyboardEvent, "code" | "key">) => e.code === "KeyN" || e.key === "n" || e.key === "N";
