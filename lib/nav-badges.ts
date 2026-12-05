"use client";

import { useMemo } from "react";
import { useFinanceData } from "@/hooks/data/use-finance-data";
import { budgetProgress, upcoming } from "@/modules/finance";

export interface NavBadge {
  count: number;
  tone: "destructive" | "warning";
  label: string;
}

/**
 * What needs attention, on the menu itself (prototype G1): Budgets — red, budgets over the limit;
 * Scheduled — amber, payments due today; nothing wrong — no badge. Stricter than Home → Needs attention:
 * the menu only flags what is wrong or due today.
 */
export function useNavBadges(): Record<string, NavBadge> {
  const { data } = useFinanceData();
  return useMemo(() => {
    if (!data) return NO_BADGES;
    const now = new Date();
    const out: Record<string, NavBadge> = {};
    const over = budgetProgress(data, now).filter((b) => b.status === "over").length;
    if (over) out["/budgets"] = { count: over, tone: "destructive", label: `${over} over the limit` };
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start.getTime() + 86_400_000 - 1);
    // Payments are saved at local midnight; `upcoming` keeps dates after `from`, so start just before the day.
    const due = upcoming(data, end, new Date(start.getTime() - 1)).filter((u) => u.source === "scheduled").length;
    if (due) out["/scheduled"] = { count: due, tone: "warning", label: `${due} due today` };
    return out;
  }, [data]);
}

const NO_BADGES: Record<string, NavBadge> = {};
