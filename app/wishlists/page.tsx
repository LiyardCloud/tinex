"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Gift, Plus } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { iconByName } from "@/lib/icons";
import { type FinanceData, wishTotals, type WishView } from "@/modules/finance";
import { listCountLabel, useWishlists, WishlistDialog, type WishlistView, WishSummary } from "@/modules/wishlists";

/**
 * Wishlists (W1). Prod: cards of lists (name, description, item count), a list page with Total and
 * Confirmed cards, Confirmed / Wishlist sections; a tap toggled Confirmed.
 * Here (decisions 01.12): lists, each with its own page and its own icon and colour (rev2: the
 * one-page "flat" option was dropped). Confirmed stays ("planning to buy soon"), Bought is added;
 * the summary shows what buying the confirmed ones does to Runway. Desktop: summary in the rail.
 */
export default function WishlistsPage() {
  const finance = useFinanceData();
  const wishes = useWishlists();
  const error = finance.error || wishes.error;
  const retry = () => {
    finance.retry();
    wishes.retry();
  };
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? (
        <LoadError onRetry={retry} />
      ) : finance.data && wishes.lists ? (
        <Wishlists data={finance.data} base={finance.base} lists={wishes.lists} items={wishes.items} />
      ) : (
        <ScreenSkeleton rows={4} />
      )}
    </div>
  );
}

function Wishlists({ data, base, lists, items }: { data: FinanceData; base: Currency; lists: WishlistView[]; items: WishView[] }) {
  const [newList, setNewList] = useState(false);
  const empty = lists.length === 0;
  // Items of lists that no longer exist (deleted by the old app without its items) are not counted.
  const shown = useMemo(() => {
    const ids = new Set(lists.map((l) => l.id));
    return items.filter((i) => ids.has(i.wishlistId));
  }, [lists, items]);
  const add = () => setNewList(true);

  const summary = <WishSummary data={data} base={base} items={shown} />;

  return (
    <>
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Wishlists</h1>
        {!empty && (
          <Button size="sm" variant="outline" onClick={add}>
            <Plus />
            New list
          </Button>
        )}
      </header>

      {empty ? (
        <EmptyState
          icon={Gift}
          title="No wishlists yet"
          description="Make a list for a goal — a trip, a home office, gifts — and add what you want to buy."
          className="py-16"
          action={
            <Button size="sm" onClick={add}>
              <Plus />
              New list
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="md:hidden">{summary}</div>
            <Lists data={data} lists={lists} items={shown} base={base} />
          </div>
          <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">{summary}</aside>
        </div>
      )}

      <WishlistDialog open={newList} onOpenChange={setNewList} />
    </>
  );
}

/** One row per list: name, how many open wishes, open total and the confirmed (planned) part. */
function Lists({ data, lists, items, base }: { data: FinanceData; lists: WishlistView[]; items: WishView[]; base: Currency }) {
  return (
    <WidgetCard title="Lists" action={<span className="text-muted-foreground text-xs">{lists.length}</span>} list>
      {lists.map((w) => {
        const own = items.filter((i) => i.wishlistId === w.id);
        const t = wishTotals(data, own, base);
        return (
          <Link
            key={w.id}
            href={`/wishlists/${w.id}`}
            className="flex items-center gap-3 px-4 py-2.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <IconTile icon={iconByName(w.icon)} color={w.color} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-sm">{w.name}</span>
              <span className="block truncate text-muted-foreground text-xs">{listCountLabel(t.count, own.length)}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end">
              <Money amount={t.open} currency={base} whole className="font-semibold text-sm" />
              {t.confirmed > 0 && (
                <span className="text-muted-foreground text-xs tabular-nums">
                  <Money amount={t.confirmed} currency={base} whole /> planned
                </span>
              )}
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        );
      })}
    </WidgetCard>
  );
}
