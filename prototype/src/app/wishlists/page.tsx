"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Gift, Plus } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import { WishlistDialog } from "@/components/wishlists/wish-dialogs";
import { WishSummary } from "@/components/wishlists/wish-summary";
import { wishTotals } from "@/lib/finance";
import { iconByName } from "@/lib/icons";
import { useMockData } from "@/lib/mock/store";
import type { Currency, MockData, Wishlist } from "@/lib/mock/types";
import { usePrefs } from "@/lib/prefs";

/**
 * Wishlists (W1). Prod: cards of lists (name, description, item count), a list page with Total and
 * Confirmed cards, Confirmed / Wishlist sections; a tap toggled Confirmed.
 * Here (decisions 01.12): lists, each with its own page and its own icon and colour (rev2: the
 * one-page "flat" option was dropped). Confirmed stays ("planning to buy soon"), Bought is added;
 * the summary shows what buying the confirmed ones does to Runway.
 */
export default function WishlistsPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {data ? <Wishlists data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Wishlists({ data }: { data: MockData }) {
  const { baseCurrency: base } = usePrefs();
  const [newList, setNewList] = useState(false);
  const all = data.wishlists.flatMap((w) => w.items);
  const empty = data.wishlists.length === 0;
  const add = () => setNewList(true);

  const summary = <WishSummary data={data} base={base} items={all} />;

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
            <Lists lists={data.wishlists} base={base} />
          </div>
          <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">{summary}</aside>
        </div>
      )}

      <WishlistDialog open={newList} onOpenChange={setNewList} />
    </>
  );
}

/** One row per list: name, how many open wishes, open total and the confirmed (planned) part. */
function Lists({ lists, base }: { lists: Wishlist[]; base: Currency }) {
  return (
    <WidgetCard title="Lists" action={<span className="text-muted-foreground text-xs">{lists.length}</span>} list>
      {lists.map((w) => {
        const t = wishTotals(w.items, base);
        const sub = t.count === 0 ? (w.items.length ? "All bought" : "Empty") : `${t.count} ${t.count === 1 ? "wish" : "wishes"}`;
        return (
          <Link
            key={w.id}
            href={`/wishlists/${w.id}`}
            className="flex items-center gap-3 px-4 py-2.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <IconTile icon={iconByName(w.icon)} color={w.color} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-sm">{w.name}</span>
              <span className="block truncate text-muted-foreground text-xs">{sub}</span>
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
