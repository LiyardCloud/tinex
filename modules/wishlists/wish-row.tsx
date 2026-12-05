"use client";

import { Check, ExternalLink, Star } from "lucide-react";
import { Money } from "@/components/tinex/money";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import { toastManager } from "@/components/ui/toast";
import type { Currency } from "@/core/models";
import { useUpdateWishlistItem } from "@/hooks/data";
import { dateFmt } from "@/lib/date-format";
import { convertWith } from "@/lib/rates";
import { cn } from "@/lib/utils";
import { type FinanceData, wishGroups, type WishView } from "@/modules/finance";

const shortDate = (d: Date) => dateFmt({ day: "numeric", month: "short" }).format(d);

/**
 * One wish (W1). Prod: a card; a tap toggled Confirmed, edit / delete icons on the card.
 * Here: the star on the left toggles Confirmed (the prod quick action, no dialog), the row opens Edit
 * (status Wish / Confirmed / Bought, link, list, delete), the link icon opens the shop.
 * Bought rows are dimmed, struck through and show when.
 */
export function WishRow({ data, item, base, onOpen }: { data: Pick<FinanceData, "rates">; item: WishView; base: Currency; onOpen: () => void }) {
  const update = useUpdateWishlistItem();
  const bought = item.status === "bought";
  const confirmed = item.status === "confirmed";
  const toggle = () => {
    const status = confirmed ? "wish" : "confirmed";
    update
      .mutateAsync({ id: item.id, input: { status } })
      .then(() => toastManager.add({ type: "success", title: confirmed ? `${item.name}: back to wishes` : `${item.name}: planning to buy` }))
      .catch(() =>
        toastManager.add({
          type: "error",
          title: "Couldn't change the wish",
          description: "Check your connection and try again.",
          actionProps: { children: "Retry", onClick: toggle },
        }),
      );
  };
  return (
    <div className={cn("flex items-center gap-1 pr-2 pl-2 transition-colors hover:bg-surface-hover", bought && "opacity-60")}>
      {bought ? (
        <span className="flex size-10 shrink-0 items-center justify-center text-income" aria-label="Bought">
          <Check className="size-4.5" />
        </span>
      ) : (
        <Button
          variant="ghost"
          size="icon-lg"
          onClick={toggle}
          disabled={update.isPending}
          aria-pressed={confirmed}
          aria-label={confirmed ? `Unconfirm ${item.name}` : `Confirm ${item.name}`}
          className="size-10 hover:bg-transparent sm:size-10"
        >
          <Star className={cn("size-4.5 opacity-100", confirmed ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
        </Button>
      )}
      <Button
        variant="ghost"
        onClick={onOpen}
        className="h-auto min-w-0 flex-1 justify-start gap-3 whitespace-normal rounded-lg border-0 px-0 py-2.5 pr-1 text-left font-normal text-base hover:bg-transparent sm:h-auto sm:text-sm"
      >
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium text-sm", bought && "line-through decoration-muted-foreground/60")}>{item.name}</span>
          {bought && item.boughtAt && <span className="block truncate text-muted-foreground text-xs">Bought {shortDate(item.boughtAt)}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <Money amount={item.price} currency={item.currency} tone={bought ? "muted" : "none"} className="font-semibold text-sm" />
          {item.currency !== base && !bought && (
            <span className="text-muted-foreground text-xs tabular-nums">
              ≈<Money amount={convertWith(data.rates, item.price, item.currency, base)} currency={base} whole />
            </span>
          )}
        </span>
      </Button>
      {item.url && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Open ${item.name} in the shop`}
          className="shrink-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
          render={<a href={item.url} target="_blank" rel="noreferrer" />}
        >
          <ExternalLink className="size-4" />
        </Button>
      )}
    </div>
  );
}

/** Confirmed / Wishes / Bought cards with a total each (prod: Confirmed and Wishlist sections). Confirmed by price, Bought newest first. */
export function WishGroups({ data, items, base, onOpen }: { data: Pick<FinanceData, "rates">; items: WishView[]; base: Currency; onOpen: (i: WishView) => void }) {
  return (
    <>
      {wishGroups(data, items, base).map((g) => (
        <WidgetCard
          key={g.status}
          title={g.title}
          action={<span className="text-muted-foreground text-xs tabular-nums">{g.status === "bought" ? g.items.length : <Money amount={g.total} currency={base} whole />}</span>}
          list
        >
          {g.items.map((i) => (
            <WishRow key={i.id} data={data} item={i} base={base} onOpen={() => onOpen(i)} />
          ))}
        </WidgetCard>
      ))}
    </>
  );
}
