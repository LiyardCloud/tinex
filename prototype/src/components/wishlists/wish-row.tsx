"use client";

import { Check, ExternalLink, Star } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { Money } from "@/components/tinex/money";
import { toastManager } from "@/components/ui/toast";
import { mockActions } from "@/lib/mock/store";
import { convert } from "@/lib/rates";
import type { Currency, WishlistItem, WishStatus } from "@/lib/mock/types";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

export const shortDate = (d: Date) => dateFmt({ day: "numeric", month: "short" }).format(d);

/**
 * One wish (W1). Prod: a card; a tap toggled Confirmed, edit / delete icons on the card.
 * Here: the star on the left toggles Confirmed (the prod quick action), the row opens Edit
 * (status Wish / Confirmed / Bought, link, delete), the link icon opens the shop.
 * Bought rows are dimmed and show when.
 */
export function WishRow({ item, base, sub, onOpen }: { item: WishlistItem; base: Currency; sub?: string; onOpen: () => void }) {
  const bought = item.status === "bought";
  const confirmed = item.status === "confirmed";
  const line = bought ? `Bought ${shortDate(new Date(item.boughtAt ?? Date.now()))}` : sub;
  const toggle = () => {
    mockActions.updateWishItem(item.id, { status: confirmed ? "wish" : "confirmed" });
    toastManager.add({ title: confirmed ? `${item.name}: back to wishes` : `${item.name}: planning to buy`, type: "success" });
  };
  return (
    <div className={cn("flex items-center gap-1 pr-2 pl-2 transition-colors hover:bg-surface-hover", bought && "opacity-60")}>
      {bought ? (
        <span className="flex size-10 shrink-0 items-center justify-center text-income" aria-label="Bought">
          <Check className="size-4.5" />
        </span>
      ) : (
        <button
          type="button"
          onClick={toggle}
          aria-pressed={confirmed}
          aria-label={confirmed ? `Unconfirm ${item.name}` : `Confirm ${item.name}`}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Star className={cn("size-4.5", confirmed ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
        </button>
      )}
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pr-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium text-sm", bought && "line-through decoration-muted-foreground/60")}>{item.name}</span>
          {line && <span className="block truncate text-muted-foreground text-xs">{line}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <Money amount={item.price} currency={item.currency} tone={bought ? "muted" : "none"} className="font-semibold text-sm" />
          {item.currency !== base && !bought && (
            <span className="text-muted-foreground text-xs tabular-nums">
              ≈<Money amount={convert(item.price, item.currency, base)} currency={base} whole />
            </span>
          )}
        </span>
      </button>
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${item.name} in the shop`}
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ExternalLink className="size-4" />
        </a>
      )}
    </div>
  );
}

const GROUPS: { status: WishStatus; title: string }[] = [
  { status: "confirmed", title: "Confirmed" },
  { status: "wish", title: "Wishes" },
  { status: "bought", title: "Bought" },
];

/** Confirmed / Wishes / Bought cards with a total each (prod: Confirmed and Wishlist sections). Confirmed by price, Bought newest first. */
export function WishGroups({ items, base, sub, onOpen }: { items: WishlistItem[]; base: Currency; sub?: (i: WishlistItem) => string | undefined; onOpen: (i: WishlistItem) => void }) {
  return (
    <>
      {GROUPS.map(({ status, title }) => {
        const list = items
          .filter((i) => i.status === status)
          .sort((a, b) => (status === "bought" ? ((b.boughtAt ?? "") > (a.boughtAt ?? "") ? 1 : -1) : convert(b.price, b.currency, base) - convert(a.price, a.currency, base)));
        if (list.length === 0) return null;
        const total = list.reduce((a, i) => a + convert(i.price, i.currency, base), 0);
        return (
          <WidgetCard
            key={status}
            title={title}
            action={
              <span className="text-muted-foreground text-xs tabular-nums">
                {status === "bought" ? list.length : <Money amount={total} currency={base} whole />}
              </span>
            }
            list
          >
            {list.map((i) => (
              <WishRow key={i.id} item={i} base={base} sub={sub?.(i)} onOpen={() => onOpen(i)} />
            ))}
          </WidgetCard>
        );
      })}
    </>
  );
}
