"use client";

import { iconByName } from "@/lib/icons";
import type { CategoryView as Category, Currency } from "@/lib/view-types";
import { cn } from "@/lib/utils";
import { Money } from "./money";

/**
 * Budget progress ring (Home budgets widget). Color by state, plus a text state for
 * people who don't read color: "left" / "over".
 */
export function BudgetRing({
  category,
  spent,
  limit,
  currency,
  className,
}: {
  category: Category;
  spent: number;
  limit: number;
  currency: Currency;
  className?: string;
}) {
  const ratio = spent / limit;
  const r = 22;
  const c = 2 * Math.PI * r;
  const tone = ratio >= 1 ? "var(--expense)" : ratio >= 0.8 ? "var(--warning)" : category.color;
  const Icon = iconByName(category.icon);
  const left = limit - spent;
  return (
    <div className={cn("flex w-[104px] shrink-0 flex-col items-center gap-1.5 text-center", className)}>
      <div className="relative size-14">
        <svg viewBox="0 0 56 56" className="-rotate-90 size-14" aria-hidden>
          <circle cx="28" cy="28" r={r} fill="none" stroke="var(--divider)" strokeWidth="5" />
          <circle
            cx="28"
            cy="28"
            r={r}
            fill="none"
            stroke={tone}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${Math.min(ratio, 1) * c} ${c}`}
          />
        </svg>
        <Icon className="absolute inset-0 m-auto size-5" style={{ color: category.color }} aria-hidden />
      </div>
      <p className="w-full truncate font-medium text-xs">{category.name}</p>
      <p className={cn("text-[11px] leading-tight", ratio >= 1 ? "text-expense" : "text-muted-foreground")}>
        {ratio >= 1 ? (
          <>
            <Money amount={-left} currency={currency} sign="none" /> over
          </>
        ) : (
          <>
            <Money amount={left} currency={currency} /> left
          </>
        )}
      </p>
    </div>
  );
}
