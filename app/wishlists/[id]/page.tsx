"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Gift, Pencil, Plus } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { iconByName } from "@/lib/icons";
import type { FinanceData, WishView } from "@/modules/finance";
import { useWishlists, WishGroups, WishItemDialog, WishlistDialog, type WishlistView, WishSummary } from "@/modules/wishlists";

/**
 * One wishlist (W1). Prod: Total Amount and Confirmed cards, a full-width Add Item
 * button, Confirmed and Wishlist sections, a tap toggled Confirmed.
 * Here: the same summary as the overview but for this list (with the Runway line), Confirmed /
 * Wishes / Bought; the star toggles Confirmed, the row opens Edit. Desktop: summary in the rail.
 */
export default function WishlistPage() {
  const finance = useFinanceData();
  const wishes = useWishlists();
  const { id } = useParams<{ id: string }>();
  const list = wishes.lists?.find((w) => w.id === id);
  const error = finance.error || wishes.error;
  const retry = () => {
    finance.retry();
    wishes.retry();
  };
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? (
        <LoadError onRetry={retry} />
      ) : !finance.data || !wishes.lists ? (
        <ScreenSkeleton rows={4} />
      ) : list ? (
        <ListView data={finance.data} base={finance.base} list={list} lists={wishes.lists} items={wishes.items} />
      ) : (
        <EmptyState
          icon={Gift}
          title="List not found"
          description="It may have been deleted."
          className="py-16"
          action={
            <Button size="sm" variant="outline" render={<Link href="/wishlists" />}>
              Back to wishlists
            </Button>
          }
        />
      )}
    </div>
  );
}

function ListView({ data, base, list, lists, items }: { data: FinanceData; base: Currency; list: WishlistView; lists: WishlistView[]; items: WishView[] }) {
  const [editing, setEditing] = useState(false);
  // The last opened item stays while the dialog closes, so its title does not flip to «New wish».
  const [dialog, setDialog] = useState<{ open: boolean; item?: WishView }>({ open: false });
  const openItem = (item?: WishView) => setDialog({ open: true, item });
  const own = useMemo(() => items.filter((i) => i.wishlistId === list.id), [items, list.id]);
  const summary = <WishSummary data={data} base={base} items={own} />;
  const add = (
    <Button size="sm" variant="outline" onClick={() => openItem()}>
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
        <span className="hidden md:block">{own.length > 0 && add}</span>
        <Button variant="outline" size="icon" aria-label="Edit list" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      </header>

      {own.length === 0 ? (
        <EmptyState
          icon={Gift}
          title="Nothing here yet"
          description="Add what you want to buy for this list. Star it when you plan to buy it soon."
          className="py-16"
          action={
            <Button size="sm" onClick={() => openItem()}>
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
            <WishGroups data={data} items={own} base={base} onOpen={(i) => openItem(i)} />
          </div>
          <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">{summary}</aside>
        </div>
      )}

      <WishlistDialog open={editing} onOpenChange={setEditing} list={list} itemCount={own.length} />
      <WishItemDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        data={data}
        base={base}
        lists={lists}
        item={dialog.item}
        listId={list.id}
      />
    </>
  );
}
