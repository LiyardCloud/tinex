"use client";

import { Money } from "@/components/tinex/money";
import { WidgetCard } from "@/components/tinex/widget-card";
import type { Currency } from "@/core/models";
import { cn } from "@/lib/utils";
import { type FinanceData, wishRunway, wishTotals, type WishView } from "@/modules/finance";

export const runwayMonths = (n: number) => `${n.toFixed(1)} mo`;

/**
 * Totals of a set of wishes (W1). Prod: Total Amount and Confirmed cards on a list page.
 * Here: Planning to buy (Confirmed) as the main number, all open wishes and bought next to it,
 * and what buying the confirmed ones does to Runway (decision 01.12: the Home formula — cash and
 * cards, last 3 months' spend, no income).
 */
export function WishSummary({ data, base, items, title = "Planning to buy" }: { data: FinanceData; base: Currency; items: WishView[]; title?: string }) {
  const t = wishTotals(data, items, base);
  // Home already takes the confirmed ones off Runway: «before» is without them, «after» is Home's number.
  const impact = t.confirmed > 0 ? wishRunway(data, base, t.confirmed, undefined, t.confirmed) : null;
  return (
    <WidgetCard title={title} className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">Confirmed · {items.filter((i) => i.status === "confirmed").length}</p>
        <Money amount={t.confirmed} currency={base} whole className="block font-bold text-3xl tracking-tight" />
        {impact ? (
          <p className="mt-0.5 text-muted-foreground text-xs">
            Buying them: Runway {runwayMonths(impact.before)} →{" "}
            <span className={cn("font-medium", impact.short ? "text-destructive-foreground" : "text-foreground")}>{runwayMonths(impact.after)}</span>
            {impact.short && " · more than your cash and cards"}
          </p>
        ) : (
          t.confirmed === 0 && <p className="mt-0.5 text-muted-foreground text-xs">Star a wish when you plan to buy it soon.</p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">All wishes · {t.count}</p>
          <p className="font-semibold text-sm">
            <Money amount={t.open} currency={base} whole />
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">Bought</p>
          <p className="font-semibold text-sm">
            <Money amount={t.bought} currency={base} whole />
          </p>
        </div>
      </div>
    </WidgetCard>
  );
}
