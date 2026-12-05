"use client";

import type { DayGroupData } from "@/lib/finance";
import { dayKey } from "@/lib/period";
import { Money } from "./money";
import { useLab } from "@/lib/lab";
import { ListPanel, Panel } from "./panel";
import { dateFmt } from "@/lib/date-format";

const dayLabel = (iso: string) => {
  const key = dayKey(iso);
  const now = new Date();
  if (key === dayKey(now)) return "Today";
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key === dayKey(y)) return "Yesterday";
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  if (key === dayKey(t)) return "Tomorrow";
  const d = new Date(iso);
  return dateFmt({
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  }).format(d);
};

const DAY_STYLES = ["card", "out"] as const;

/**
 * A day of transactions in one card. Header (date + day total) sits INSIDE the card as a darker strip,
 * like every dashboard widget (approved I3/I6). This replaces the V1 grouping from TNX-27, where the date sat
 * above the card; `?day=out` still shows V1 for comparison.
 */
export function DayGroup({ group, children }: { group: DayGroupData; children: React.ReactNode }) {
  const style = useLab("day", DAY_STYLES, "card");
  const total = <Money amount={group.total} currency={group.currency} sign="always" tone="muted" className="text-xs" />;
  if (style === "out")
    return (
      <section aria-label={dayLabel(group.date)} className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <h3 className="font-semibold text-sm">{dayLabel(group.date)}</h3>
          {total}
        </div>
        <ListPanel>{children}</ListPanel>
      </section>
    );
  return (
    <Panel className="p-0">
      <section aria-label={dayLabel(group.date)}>
        <div className="flex min-h-10 items-center justify-between gap-2 border-divider border-b bg-muted px-4 dark:bg-black/25">
          <h3 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">{dayLabel(group.date)}</h3>
          {total}
        </div>
        <div className="divide-y divide-divider">{children}</div>
      </section>
    </Panel>
  );
}
