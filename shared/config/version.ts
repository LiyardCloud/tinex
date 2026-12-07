/**
 * Application Version Configuration
 *
 * HOW TO UPDATE:
 * 1. Change APP_VERSION to the new version number
 * 2. Add a new entry at the TOP of CHANGELOG array
 * 3. Set isHighlight: true for entries shown in the "What's New" popup
 *
 * Version format: MAJOR.MINOR.PATCH
 * - MAJOR: Breaking changes or major features
 * - MINOR: New features, enhancements
 * - PATCH: Bug fixes, small improvements
 */

export const APP_VERSION = "2.1.0";

export interface ChangelogEntry {
  version: string;
  date: string; // Format: YYYY-MM-DD
  title: string; // Short title for the version
  changes: {
    type: "feature" | "improvement" | "fix" | "breaking";
    text: string;
    title?: string; // Short bold line above the text in "What's New" (optional)
    icon?: "home" | "add" | "transfer" | "runway"; // Icon tile in "What's New" (optional; default by type)
    isHighlight?: boolean; // Show in "What's New" popup
  }[];
}

/**
 * Changelog entries - newest first
 *
 * To add a new version:
 * 1. Add new entry at the TOP of this array
 * 2. Update APP_VERSION constant above
 * 3. Mark important changes with isHighlight: true
 */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "2.1.0",
    date: "2026-12-06",
    title: "Ask Claude about your money",
    changes: [
      {
        type: "feature",
        title: "Payments from bank notifications",
        text: "An iPhone Shortcut can send Privat24, monobank and Bybit Card payment notifications to Tinex, and they become transactions on their own, marked with a bell. Pick the account once per card in Settings → Bank notifications.",
        isHighlight: true,
      },
      {
        type: "improvement",
        text: "Available balance on Home now takes off what is already planned: scheduled payments and future-dated expenses of the next 30 days, and confirmed wishes. Runway counts confirmed wishes too. On Accounts, the group of cash and card accounts is now called Everyday.",
      },
      {
        type: "improvement",
        text: "Accounts are listed by how often you use them: the one with the most entries in the last 30 days comes first on Home, in Accounts and in every account picker. Available balance on Home now shows cents, like Total.",
      },
      {
        type: "improvement",
        text: "Statement import leaves out operations already added from a bank notification, so a Monobank or PrivatBank statement doesn't add them twice.",
      },
      {
        type: "feature",
        title: "Notifications",
        text: "Tinex tells you when a budget reaches 80% and 100%, the day before a scheduled payment, and sums up your week on Sunday evening. Turn them on in Settings; on iPhone, add Tinex to the Home Screen first and open it from there.",
        isHighlight: true,
      },
      {
        type: "feature",
        title: "Connect Claude",
        text: "Add Tinex to Claude as a connector and ask how much you spent this month, add an expense or plan a purchase. Claude asks before it deletes anything. Settings → Connected apps has the address.",
        isHighlight: true,
      },
      {
        type: "improvement",
        title: "Add several in a row",
        icon: "add",
        text: "After Add the form stays open and empties for the next one, keeping the account and date. The category follows the name, and the accounts and categories you use most come first.",
        isHighlight: true,
      },
      {
        type: "improvement",
        text: "Date fields write the day as 06.12.2026 and the time in 24 hours on any browser language, with a calendar to pick from. Settings → Date format switches to 12/06/2026 or 2026-12-06.",
      },
      {
        type: "fix",
        text: "The N shortcut for Add works with any keyboard layout, Ukrainian included.",
      },
      {
        type: "fix",
        text: "Opening Tinex on a weak connection no longer shows a zero balance and «Add an account»: you see your last numbers, or «Couldn't load this» with Try again.",
      },
    ],
  },
  {
    version: "2.0.3",
    date: "2026-12-06",
    title: "In step with your other devices",
    changes: [
      {
        type: "improvement",
        title: "Your other devices",
        text: "Transactions added, edited or deleted on another device show up as soon as you come back to Tinex or open another screen.",
        isHighlight: true,
      },
      { type: "feature", text: "API tokens in Settings: let your scripts and apps read or change your data through the Tinex API" },
      { type: "feature", text: "Connected apps in Settings: see the apps you allowed to use your Tinex data and disconnect them" },
    ],
  },
  {
    version: "2.0.2",
    date: "2026-12-06",
    title: "Balances you can trust",
    changes: [
      {
        type: "fix",
        title: "Balances stay right",
        text: "A transaction and its account balance are now saved together. Adding several quickly, a failed save or a second device no longer leaves the balance off.",
        isHighlight: true,
      },
      { type: "fix", text: "Deleting an imported transaction lets you import that statement row again" },
      { type: "fix", text: "Changing an account's balance keeps what another device added in the meantime" },
    ],
  },
  {
    version: "2.0.1",
    date: "2026-12-06",
    title: "Lighter on your data",
    changes: [
      {
        type: "improvement",
        title: "Fewer reloads",
        text: "Saving, editing or deleting a transaction no longer loads your whole history again, and switching screens uses what is already loaded.",
        isHighlight: true,
      },
    ],
  },
  {
    version: "2.0.0",
    date: "2026-12-05",
    title: "Tinex 2.0 — a new look",
    changes: [
      { type: "feature", title: "A calmer Home", icon: "home", text: "Balance, runway and only what needs attention. Transactions moved to their own page.", isHighlight: true },
      { type: "improvement", title: "One Add for everything", icon: "add", text: "Expense, income and transfer in one dialog. Press N on desktop.", isHighlight: true },
      { type: "improvement", title: "Transfers in two currencies", icon: "transfer", text: "Enter what you sent and what arrived — the loss on the rate is shown.", isHighlight: true },
      { type: "feature", title: "Runway", icon: "runway", text: "How many months your money lasts at your usual spending.", isHighlight: true },
      { type: "improvement", text: "New design on every screen: dark and light themes, desktop sidebar, phone bottom bar" },
      { type: "improvement", text: "Transactions: filters in the address bar, day totals, summary and spending by category" },
      { type: "improvement", text: "Accounts: Available and Savings, archive instead of delete, change currency with the history converted" },
      { type: "improvement", text: "Analytics: period switcher with custom ranges, insights, income sources, Runway over time, FX loss on transfers" },
      { type: "improvement", text: "Budgets: rings on Home, a «today» mark on the bar, history by period" },
      { type: "breaking", text: "Scheduled payments are a forecast now: they never change a balance until you add the transaction" },
      { type: "improvement", text: "Categories: category page with its history, merge one category into another" },
      { type: "improvement", text: "Import: Monobank CSV and PrivatBank PDF with a review step, «Already imported» rows and Undo" },
      { type: "feature", text: "Settings: number format, export and restore a backup, What's new" },
      { type: "improvement", text: "Wishlists: Wish / Confirmed / Bought, shop links and the Runway impact of what you plan to buy" },
      { type: "feature", text: "A new welcome page for signed-out visitors" },
      { type: "breaking", text: "Trustee PDF and HomeBank QIF import are no longer offered on the Import page" },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-02-28",
    title: "Transfers & Smooth Navigation",
    changes: [
      {
        type: "feature",
        text: "Transfer losses analytics — track currency conversion losses across all transfers",
        isHighlight: true,
      },
      {
        type: "feature",
        text: "Transfer form — add transfers between accounts directly from the dashboard",
        isHighlight: true,
      },
      {
        type: "improvement",
        text: "Transaction form redesigned with a smooth bottom sheet",
        isHighlight: true,
      },
      {
        type: "improvement",
        text: "Account page redesigned — currency gallery, settings panel, and smooth animations",
      },
      {
        type: "feature",
        text: "Swipe navigation — swipe left/right to switch between main pages",
        isHighlight: true,
      },
      {
        type: "feature",
        text: "Transaction fee field — record bank fees on transfers and transactions",
      },
      {
        type: "improvement",
        text: "Animated bottom nav with sliding glow indicator",
      },
      {
        type: "fix",
        text: "Fixed exchange rate fetching and conversion logic",
      },
      {
        type: "fix",
        text: "Fixed transaction update not reflecting correct exchange rates",
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-02-27",
    title: "Faster & Refreshed",
    changes: [
      {
        type: "improvement",
        text: "Redesigned UI with glassmorphism style across all pages",
        isHighlight: true,
      },
      {
        type: "feature",
        text: "Offline-first caching — app loads instantly from local cache",
        isHighlight: true,
      },
      {
        type: "improvement",
        text: "Balances update immediately after adding or editing a transaction",
        isHighlight: true,
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2025-01-31",
    title: "Smarter Transactions",
    changes: [
      {
        type: "feature",
        text: "What's New popup on app updates",
        isHighlight: true,
      },
      { type: "feature", text: "Changelog page in Menu" },
      {
        type: "improvement",
        text: "Smarter category suggestions when adding transactions",
        isHighlight: true,
      },
      {
        type: "improvement",
        text: "Better navigation after deleting a transaction",
      },
      { type: "fix", text: "Fixed error when deleting transactions" },
    ],
  },
  {
    version: "1.0.0",
    date: "2025-01-31",
    title: "Initial Release",
    changes: [
      {
        type: "feature",
        text: "Transaction tracking with categories and tags",
        isHighlight: true,
      },
      {
        type: "feature",
        text: "Multi-currency support with automatic conversion",
        isHighlight: true,
      },
      {
        type: "feature",
        text: "Bank statement import (PDF, CSV)",
        isHighlight: true,
      },
      {
        type: "feature",
        text: "AI-powered financial assistant",
        isHighlight: true,
      },
      { type: "feature", text: "Analytics and spending insights" },
      { type: "feature", text: "Budget management" },
      { type: "feature", text: "Wishlists" },
      { type: "feature", text: "Dark theme optimized for mobile" },
    ],
  },
];

/**
 * Get the latest changelog entry
 */
export function getLatestChangelog(): ChangelogEntry | null {
  return CHANGELOG[0] || null;
}

/**
 * Get highlighted changes for the "What's New" popup
 */
export function getHighlightedChanges(): ChangelogEntry["changes"] {
  const latest = getLatestChangelog();
  if (!latest) return [];
  return latest.changes.filter((c) => c.isHighlight);
}

/**
 * Get change type label and color
 */
export function getChangeTypeConfig(
  type: ChangelogEntry["changes"][0]["type"],
) {
  switch (type) {
    case "feature":
      return { label: "New", color: "bg-emerald-500/20 text-emerald-400" };
    case "improvement":
      return { label: "Improved", color: "bg-blue-500/20 text-blue-400" };
    case "fix":
      return { label: "Fixed", color: "bg-amber-500/20 text-amber-400" };
    case "breaking":
      return { label: "Changed", color: "bg-red-500/20 text-red-400" };
    default:
      return { label: "Update", color: "bg-gray-500/20 text-gray-400" };
  }
}
