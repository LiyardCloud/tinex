"use client";

import { CalendarClock } from "lucide-react";
import { iconByName } from "@/lib/icons";
import type { UpcomingItem } from "@/lib/finance";
import type { MockData } from "@/lib/mock/types";
import { IconTile } from "./icon-tile";
import { Money } from "./money";
import { dateFmt } from "@/lib/date-format";

const inDays = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const n = Math.round((a - b) / 86400000);
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  return `in ${n} days`;
};

/**
 * Scheduled payment or future transaction. Forecast only: no Execute button
 * (the real one comes by hand or by import — Execute made duplicates, TNX-61).
 */
export function UpcomingRow({ data, item }: { data: MockData; item: UpcomingItem }) {
  const cat = data.categories.find((c) => c.id === item.categoryId);
  const income = item.kind === "income";
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <IconTile icon={cat ? iconByName(cat.icon) : CalendarClock} color={cat?.color ?? "#64748b"} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{item.name}</span>
        <span className="text-muted-foreground text-xs">
          {dateFmt({ day: "numeric", month: "short" }).format(new Date(item.date))} · {inDays(item.date)}
          {income && " · expected, not counted"}
        </span>
      </span>
      <Money amount={income ? item.amount : -item.amount} currency={item.currency} sign="always" tone={income ? "muted" : "expense"} className="font-semibold text-sm" />
    </div>
  );
}
