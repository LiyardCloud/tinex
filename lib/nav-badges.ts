"use client";

export interface NavBadge {
  count: number;
  tone: "destructive" | "warning";
  label: string;
}

/**
 * What needs attention, on the menu itself (prototype G1): Budgets — red, budgets over the limit;
 * Scheduled — amber, payments due today; nothing wrong — no badge.
 * The statuses come from modules/finance (TNX-88); until then no badges are shown.
 */
export function useNavBadges(): Record<string, NavBadge> {
  return NO_BADGES;
}

const NO_BADGES: Record<string, NavBadge> = {};
