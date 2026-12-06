"use client";

import { CalendarClock } from "lucide-react";
import { iconByName } from "@/lib/icons";
import type { CategoryView, UpcomingItem } from "@/lib/view-types";
import { IconTile } from "./icon-tile";
import { Money } from "./money";
import { inDays, shortDate } from "@/lib/date-format";

/**
 * Scheduled payment or future transaction. Forecast only: no Execute button
 * (the real one comes by hand or by import — Execute made duplicates, TNX-61).
 */
export function UpcomingRow({ item, category: cat }: { item: UpcomingItem; category?: Pick<CategoryView, "icon" | "color"> }) {
  const income = item.kind === "income";
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <IconTile icon={cat ? iconByName(cat.icon) : CalendarClock} color={cat?.color ?? "#64748b"} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{item.name}</span>
        <span className="text-muted-foreground text-xs">
          {shortDate(new Date(item.date))} · {inDays(new Date(item.date))}
          {income && " · expected, not counted"}
        </span>
      </span>
      <Money amount={income ? item.amount : -item.amount} currency={item.currency} sign="always" tone={income ? "muted" : "expense"} className="font-semibold text-sm" />
    </div>
  );
}
