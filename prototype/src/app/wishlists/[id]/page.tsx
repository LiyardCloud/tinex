"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Gift, Pencil, Plus } from "lucide-react";
import { PageSkeleton } from "@/components/page";
import { IconTile } from "@/components/tinex/icon-tile";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import { WishItemDialog, WishlistDialog } from "@/components/wishlists/wish-dialogs";
import { WishGroups } from "@/components/wishlists/wish-row";
import { WishSummary } from "@/components/wishlists/wish-summary";
import { iconByName } from "@/lib/icons";
import { useMockData } from "@/lib/mock/store";
import type { MockData, Wishlist, WishlistItem } from "@/lib/mock/types";
import { usePrefs } from "@/lib/prefs";

/**
 * One wishlist (W1). Prod: Total Amount and Confirmed cards, a full-width Add Item
 * button, Confirmed and Wishlist sections, a tap toggled Confirmed.
 * Here: the same summary as the overview but for this list (with the Runway line), Planning to buy /
 * Wishes / Bought; the star toggles Confirmed, the row opens Edit. Desktop: summary in the rail.
 */
export default function WishlistPage() {
  const data = useMockData();
  const { id } = useParams<{ id: string }>();
  const list = data?.wishlists.find((w) => w.id === id);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {!data ? <PageSkeleton /> : list ? <ListView data={data} list={list} /> : <p className="text-muted-foreground text-sm">List not found.</p>}
    </div>
  );
}

function ListView({ data, list }: { data: MockData; list: Wishlist }) {
  const { baseCurrency: base } = usePrefs();
  const [editing, setEditing] = useState(false);
  const [item, setItem] = useState<{ item?: WishlistItem } | null>(null);
  const summary = <WishSummary data={data} base={base} items={list.items} />;
  const add = (
    <Button size="sm" variant="outline" onClick={() => setItem({})}>
      <Plus />
      Add wish
    </Button>
  );

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to wishlists" render={<Link href="/wishlists" />}>
          <ArrowLeft />
        </Button>
        <IconTile icon={iconByName(list.icon)} color={list.color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">{list.name}</h1>
          {list.description && <p className="truncate text-muted-foreground text-xs">{list.description}</p>}
        </div>
        <span className="hidden md:block">{list.items.length > 0 && add}</span>
        <Button variant="outline" size="icon" aria-label="Edit list" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      </header>

      {list.items.length === 0 ? (
        <EmptyState
          icon={Gift}
          title="Nothing here yet"
          description="Add what you want to buy for this list. Star it when you plan to buy it soon."
          className="py-16"
          action={
            <Button size="sm" onClick={() => setItem({})}>
              <Plus />
              Add wish
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="md:hidden">{summary}</div>
            <div className="md:hidden [&>button]:w-full">{add}</div>
            <WishGroups items={list.items} base={base} onOpen={(i) => setItem({ item: i })} />
          </div>
          <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">{summary}</aside>
        </div>
      )}

      <WishlistDialog open={editing} onOpenChange={setEditing} list={list} />
      <WishItemDialog open={item !== null} onOpenChange={(o) => !o && setItem(null)} data={data} item={item?.item} listId={list.id} />
    </>
  );
}
