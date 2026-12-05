"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import type { Category } from "@/core/models";
import { iconByName } from "@/lib/icons";
import { cn } from "@/lib/utils";
import type { BudgetState, BudgetStatus, FinanceBudget } from "@/modules/finance";

/** A budget whose category still exists: the only ones the screens show. */
export type ShownBudget = BudgetState & { category: Category };

export const isShown = (s: BudgetState): s is ShownBudget => !!s.category;

export const BUDGET_PERIOD_LABEL: Record<FinanceBudget["period"], string> = { month: "Monthly", week: "Weekly" };

export const statusColor = (status: BudgetStatus, fallback: string) =>
  status === "over" ? "var(--expense)" : status === "ahead" || status === "near" ? "var(--warning)" : fallback;

/**
 * Progress bar with a «today» mark (B1 decision 01.12): the mark sits at the share of the
 * period already gone. Bar past the mark = spending faster than the period runs.
 */
export function BudgetBar({ ratio, pace, color, className }: { ratio: number; /** Omit for a past period: no mark. */ pace?: number; color: string; className?: string }) {
  return (
    <div className={cn("relative h-2", className)}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-divider">
        <div className="h-full rounded-full" style={{ width: `${Math.min(ratio, 1) * 100}%`, backgroundColor: color, minWidth: ratio > 0 ? 4 : 0 }} />
      </div>
      {pace !== undefined && pace > 0 && pace < 1 && (
        <div aria-hidden className="-top-1 -bottom-1 absolute w-0.5 rounded-full bg-foreground/70" style={{ left: `calc(${pace * 100}% - 1px)` }} title="Today" />
      )}
    </div>
  );
}

/** One line of what the budget means today: over by, ahead of pace, or what is left per day. */
export function BudgetStatusText({ s, className }: { s: BudgetState; className?: string }) {
  const cur = s.budget.currency;
  if (s.status === "over")
    return (
      <span className={cn("text-expense", className)}>
        <Money amount={-s.left} currency={cur} /> over
      </span>
    );
  return (
    <span className={cn(s.status === "ahead" ? "text-warning" : "text-muted-foreground", className)}>
      {s.status === "ahead" && "Ahead of pace · "}
      <Money amount={s.left} currency={cur} whole /> left · <Money amount={s.perDay} currency={cur} whole />
      /day
    </span>
  );
}

/** Budget in a list: icon, name, spent of limit, the bar with today's mark, status. Opens the budget page. */
export function BudgetRow({ s }: { s: ShownBudget }) {
  const { budget, category } = s;
  const color = statusColor(s.status, category.color);
  return (
    <Link
      href={`/budgets/${budget.id}`}
      className="flex items-center gap-3 p-3 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <IconTile icon={iconByName(category.icon)} color={category.color} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium text-sm">{category.name}</span>
          <span className="shrink-0 text-sm">
            <Money amount={s.spent} currency={budget.currency} className="font-semibold" />
            <span className="text-muted-foreground"> / </span>
            <Money amount={budget.limit} currency={budget.currency} whole tone="muted" />
          </span>
        </div>
        <BudgetBar ratio={s.ratio} pace={s.pace} color={color} className="mt-2" />
        <div className="mt-1.5 flex justify-between gap-2 text-xs">
          <BudgetStatusText s={s} className="truncate" />
          <span className={cn("shrink-0 tabular-nums", s.status === "over" ? "text-expense" : "text-muted-foreground")}>{Math.round(s.ratio * 100)}%</span>
        </div>
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
