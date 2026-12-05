import {
  ArrowLeftRight,
  CalendarClock,
  ChartPie,
  FileUp,
  Gift,
  House,
  LayoutTemplate,
  type LucideIcon,
  Palette,
  PiggyBank,
  Repeat,
  Settings,
  Shapes,
  Wallet,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the bottom bar. */
  short?: string;
  icon: LucideIcon;
}

export interface NavGroup {
  /** No title = the top block (Home, Transactions, Analytics). */
  title?: string;
  items: NavItem[];
  /** Prototype-only pages: not part of the app design. */
  proto?: boolean;
}

/**
 * G1 (01.12): one list became groups — Money / Plan / Tools — in the sidebar and in More.
 * Transfer analytics is back in the menu (prod had it; v2 had only the card in Analytics).
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { href: "/", label: "Home", icon: House },
      { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
      { href: "/analytics", label: "Analytics", icon: ChartPie },
    ],
  },
  {
    title: "Money",
    items: [
      { href: "/accounts", label: "Accounts", icon: Wallet },
      { href: "/budgets", label: "Budgets", icon: PiggyBank },
      { href: "/scheduled", label: "Scheduled", icon: CalendarClock },
      { href: "/analytics/transfers", label: "Transfer analytics", short: "Transfers", icon: Repeat },
    ],
  },
  {
    title: "Plan",
    items: [
      { href: "/wishlists", label: "Wishlists", icon: Gift },
      { href: "/categories", label: "Categories", icon: Shapes },
    ],
  },
  {
    title: "Tools",
    items: [
      { href: "/import", label: "Import", icon: FileUp },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
  {
    title: "Prototype",
    proto: true,
    items: [
      { href: "/design", label: "Design system", icon: Palette },
      { href: "/states", label: "Global states", icon: LayoutTemplate },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Bottom bar on phones (Transactions is a tab now, not hidden in the menu — TNX-73). The + sits between 2nd and 3rd. */
export const MOBILE_TABS = ["/", "/transactions", "/analytics"];

function matches(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** The most specific nav item for the path: /analytics/transfers lights Transfer analytics, not Analytics too. */
export function activeHref(pathname: string): string | undefined {
  return NAV_ITEMS.filter((i) => matches(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

export function isActive(pathname: string, href: string) {
  return activeHref(pathname) === href;
}
