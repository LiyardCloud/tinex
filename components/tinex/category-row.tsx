"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { iconByName } from "@/lib/icons";
import type { CategoryRowData as Row } from "@/lib/view-types";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";
import { Money } from "./money";

/** Category spending in the period with a share bar and the change vs the previous period. */
export function CategoryBreakdownRow({ row, href, noDelta = false }: { row: Row; /** Analytics: the row opens the category page. */ href?: string; /** Previous period has no data at all: "new" on every row would be noise. */ noDelta?: boolean }) {
  const delta = row.previous ? ((row.amount - row.previous) / row.previous) * 100 : null;
  const up = delta !== null && delta > 0;
  // More spending is bad (red); more income is good (green).
  const bad = row.category.type === "expense" ? up : !up;
  const body = (
    <>
      <IconTile icon={iconByName(row.category.icon)} color={row.category.color} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium text-sm">{row.category.name}</span>
          <Money amount={row.amount} className="font-semibold text-sm" />
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-divider">
          <div className="h-full rounded-full" style={{ width: `${Math.max(row.share * 100, row.amount ? 2 : 0)}%`, backgroundColor: row.category.color }} />
        </div>
        <div className="mt-1 flex justify-between text-muted-foreground text-xs">
          <span>
            {Math.round(row.share * 100)}% · {row.count} {row.category.type === "income" ? (row.count === 1 ? "deposit" : "deposits") : row.count === 1 ? "payment" : "payments"}
          </span>
          {noDelta ? null : delta === null ? (
            <span>new</span>
          ) : Math.round(delta) === 0 ? (
            <span>same</span>
          ) : (
            <span className={cn(bad ? "text-expense" : "text-income")}>
              {up ? "▲" : "▼"} {Math.abs(Math.round(delta))}%
            </span>
          )}
        </div>
      </div>
      {href && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  return href ? (
    <Link href={href} className="flex items-center gap-3 p-3 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      {body}
    </Link>
  ) : (
    <div className="flex items-center gap-3 p-3">{body}</div>
  );
}
