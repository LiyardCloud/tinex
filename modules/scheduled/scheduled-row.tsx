"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { RECURRENCE_LABELS, type Currency } from "@/core/models";
import { dateFmt } from "@/lib/date-format";
import { iconByName } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { currencyOf, type FinanceData, type FinanceScheduled, scheduledMonthly } from "@/modules/finance";

/** «Monthly», «Once», … (older stored «Daily» too). */
export const repeatLabel = (r: FinanceScheduled["repeat"]) => RECURRENCE_LABELS[r] ?? r;

export const shortDate = (d: Date) => dateFmt({ day: "numeric", month: "short" }).format(d);

export function inDays(d: Date, now = new Date()) {
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const n = Math.round((a - b) / 86_400_000);
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  return `in ${n} days`;
}

/**
 * One scheduled payment (S1). Prod: a card with Execute / Edit / Delete buttons, date, repeat and account.
 * Here: a row that opens the payment page: next date (and end date), amount, and ≈ a month when that differs.
 * Ended payments are dimmed. Income is muted — expected, not counted.
 */
export function ScheduledRow({ data, s, next, base }: { data: FinanceData; s: FinanceScheduled; next: Date | null; base: Currency }) {
  const cat = data.categories.find((c) => c.id === s.categoryId);
  const currency = currencyOf(data, s.accountId, base);
  const income = s.kind === "income";
  const ended = !next;
  const monthly = scheduledMonthly(data, s, base);
  const showMonthly = !ended && s.repeat !== "once" && (s.repeat !== "monthly" || currency !== base);
  const sub = ended ? `Ended ${shortDate(s.endDate ?? s.nextDate)}` : `Next ${shortDate(next)}${s.endDate ? ` · until ${shortDate(s.endDate)}` : ""}`;
  return (
    <Link
      href={`/scheduled/${s.id}`}
      className={cn(
        "flex items-center gap-3 px-4 py-2.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        ended && "opacity-60",
      )}
    >
      <IconTile icon={cat ? iconByName(cat.icon) : CalendarClock} color={cat?.color ?? "#64748b"} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{s.name}</span>
        <span className="block truncate text-muted-foreground text-xs">{sub}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <Money amount={income ? s.amount : -s.amount} currency={currency} sign="always" tone={ended || income ? "muted" : "expense"} className="font-semibold text-sm" />
        {showMonthly && (
          <span className="text-muted-foreground text-xs tabular-nums">
            ≈<Money amount={monthly} currency={base} whole /> / mo
          </span>
        )}
      </span>
    </Link>
  );
}
