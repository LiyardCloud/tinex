"use client";

import { useMemo } from "react";
import { budgetProgress, upcoming } from "@/lib/finance";
import { useMockData } from "@/lib/mock/store";

export interface NavBadge {
  count: number;
  tone: "destructive" | "warning";
  label: string;
}

/**
 * G1: what needs attention, on the menu itself. Budgets: over the limit. Scheduled: due today.
 * Stricter than Home → Needs attention (which also warns at 80% and a week ahead): the menu only
 * flags what is wrong or due today.
 */
export function useNavBadges(): Record<string, NavBadge> {
  const data = useMockData();
  return useMemo(() => {
    if (!data) return {};
    const now = new Date();
    const out: Record<string, NavBadge> = {};
    const over = budgetProgress(data, now).filter((b) => b.status === "over").length;
    if (over) out["/budgets"] = { count: over, tone: "destructive", label: `${over} over the limit` };
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start.getTime() + 86_400_000 - 1);
    const due = upcoming(data, end, start).filter((u) => u.source === "scheduled").length;
    if (due) out["/scheduled"] = { count: due, tone: "warning", label: `${due} due today` };
    return out;
  }, [data]);
}
