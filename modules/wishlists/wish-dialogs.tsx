"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { AmountInput, CategoryPicker, parseAmount } from "@/components/tinex/pickers";
import { ColourPicker, IconPicker } from "@/components/tinex/style-pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import type { Currency } from "@/core/models";
import { useCreateWishlist, useCreateWishlistItem, useDeleteWishlist, useDeleteWishlistItem, useUpdateWishlist, useUpdateWishlistItem } from "@/hooks/data";
import { iconByName } from "@/lib/icons";
import { convertWith } from "@/lib/rates";
import { type FinanceData, wishRunway, type WishStatus, type WishView } from "@/modules/finance";
import { isShopUrl, WISHLIST_DEFAULT_COLOR, WISHLIST_DEFAULT_ICON, type WishlistView, wishCategoryId } from "./logic";
import { runwayMonths } from "./wish-summary";

const MAIN_CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];
const STATUSES: [WishStatus, string][] = [
  ["wish", "Wish"],
  ["confirmed", "Confirmed"],
  ["bought", "Bought"],
];
const STATUS_HINT: Record<WishStatus, string> = {
  wish: "Someday. Not counted anywhere.",
  confirmed: "Planning to buy soon — counted in the Runway line.",
  bought: "Done. Kept for the record, not counted. Add the real expense when it happens.",
};

const errorToast = (title: string, retry: () => void) =>
  toastManager.add({ type: "error", title, description: "Check your connection and try again.", actionProps: { children: "Retry", onClick: retry } });

/* ---------- item ---------- */

/**
 * New and Edit wish (W1). Prod: a modal with name, amount, currency, category dropdown and a
 * "Mark as confirmed (planning to buy soon)" checkbox; a separate edit modal.
 * Here: one form — price with currency, name, shop link, status Wish / Confirmed / Bought
 * (decision 01.12: prod Confirmed kept, Bought added; Bought never creates a transaction), the list when
 * there are several, and what buying it does to Runway. No category on screen (decision 01.12; the field
 * is still written for the old app, see `wishCategoryId`). The list is picked from cards with its icon and colour.
 */
export function WishItemDialog({
  open,
  onOpenChange,
  data,
  base,
  lists,
  item,
  listId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: FinanceData;
  base: Currency;
  lists: WishlistView[];
  /** Edit mode when set. */
  item?: WishView;
  /** The list a new item goes to. */
  listId: string;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
        <DialogHeader>
          <DialogTitle>{item ? "Edit wish" : "New wish"}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {open && <ItemForm data={data} base={base} lists={lists} item={item} listId={listId} actionsTarget={footer} onDone={() => onOpenChange(false)} />}
        </DialogPanel>
        <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
      </DialogPopup>
    </Dialog>
  );
}

function ItemForm({
  data,
  base,
  lists,
  item,
  listId,
  actionsTarget,
  onDone,
}: {
  data: FinanceData;
  base: Currency;
  lists: WishlistView[];
  item?: WishView;
  listId: string;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
}) {
  const askConfirm = useConfirm();
  const create = useCreateWishlistItem();
  const update = useUpdateWishlistItem();
  const remove = useDeleteWishlistItem();
  // The three main ones plus the base and the item's own currency, when those are something else.
  const currencies = useMemo(() => [...new Set([...MAIN_CURRENCIES, base, ...(item ? [item.currency] : [])])], [base, item]);
  const start = useMemo(
    () => ({
      name: item?.name ?? "",
      price: item ? String(item.price) : "",
      currency: item?.currency ?? base,
      url: item?.url ?? "",
      status: item?.status ?? ("wish" as WishStatus),
      listId: item?.wishlistId ?? listId,
    }),
    [item, listId, base],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const price = parseAmount(v.price);
  const url = v.url.trim();
  const urlOk = isShopUrl(url);
  const valid = v.name.trim().length > 0 && Number.isFinite(price) && price > 0 && urlOk;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const busy = create.isPending || update.isPending || remove.isPending;
  const impact = Number.isFinite(price) && price > 0 && v.status !== "bought" ? wishRunway(data, base, convertWith(data.rates, price, v.currency, base)) : null;

  const save = () => {
    if (!valid) return;
    const fields = { name: v.name.trim(), amount: price, currency: v.currency, status: v.status };
    const run = item
      ? update
          .mutateAsync({
            id: item.id,
            input: {
              ...fields,
              // Kept while it stays bought; a new date when it becomes bought now.
              boughtAt: v.status === "bought" ? item.boughtAt : null,
              ...(url !== item.url ? { url } : {}),
              ...(v.listId !== item.wishlistId ? { wishlistId: v.listId } : {}),
            },
          })
          .then(() => "Changes saved")
      : create
          .mutateAsync({ wishlistId: v.listId, input: { ...fields, categoryId: wishCategoryId(data.categories), ...(url ? { url } : {}) } })
          .then(() => "Wish added");
    run
      .then((title) => {
        toastManager.add({ type: "success", title });
        onDone();
      })
      .catch(() => errorToast(item ? "Couldn't save the wish" : "Couldn't add the wish", save));
  };

  const del = async () => {
    if (!item) return;
    const ok = await askConfirm({ title: `Delete ${item.name}?`, description: "It disappears from the list. Nothing else changes.", confirmLabel: "Delete", destructive: true });
    if (!ok) return;
    const run = () =>
      remove
        .mutateAsync(item.id)
        .then(() => {
          toastManager.add({ type: "success", title: `${item.name} deleted` });
          onDone();
        })
        .catch(() => errorToast("Couldn't delete the wish", run));
    run();
  };

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-5"
    >
      <div>
        <AmountInput value={v.price} onChange={(p) => set({ price: p })} currency={v.currency} label="Price" autoFocus={!item} />
        <div className="mt-2 flex justify-end">
          <Segmented options={currencies.map((c) => [c, c])} value={v.currency} onChange={(currency) => set({ currency })} small />
        </div>
      </div>

      <Input autoComplete="off" placeholder="What do you want? e.g. Standing desk" aria-label="Name" value={v.name} onChange={(e) => set({ name: e.target.value })} />

      <div>
        <Input
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="Shop link · optional"
          aria-label="Shop link"
          value={v.url}
          onChange={(e) => set({ url: e.target.value })}
          aria-invalid={!urlOk || undefined}
        />
        {!urlOk && <p className="mt-1.5 text-destructive-foreground text-xs">A link starts with https://</p>}
      </div>

      <div>
        <FormLabel>Status</FormLabel>
        <Segmented options={STATUSES} value={v.status} onChange={(status) => set({ status })} />
        <p className="mt-1.5 text-muted-foreground text-xs">{STATUS_HINT[v.status]}</p>
        {impact && (
          <p className="mt-1 text-muted-foreground text-xs">
            Buying it: Runway {runwayMonths(impact.before)} →{" "}
            <span className={impact.short ? "text-destructive-foreground" : "text-foreground"}>{runwayMonths(impact.after)}</span>
          </p>
        )}
      </div>

      {lists.length > 1 && (
        <div>
          <FormLabel>List</FormLabel>
          <CategoryPicker categories={lists} value={v.listId} onChange={(id) => set({ listId: id })} label="List" />
        </div>
      )}

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={item ? "Save" : "Add wish"}
        disabled={busy || !valid || (!!item && !dirty)}
        leading={
          item && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete wish" disabled={busy} onClick={del}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}

/* ---------- list ---------- */

/** New and Edit list (W1). Prod: name + description. rev2: plus icon and colour, like a category. Delete removes the items too. */
export function WishlistDialog({
  open,
  onOpenChange,
  list,
  itemCount = 0,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit mode when set. */
  list?: WishlistView;
  /** Items in the list (the delete confirmation says what goes with it). */
  itemCount?: number;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
        <DialogHeader>
          <DialogTitle>{list ? "Edit list" : "New list"}</DialogTitle>
        </DialogHeader>
        <DialogPanel>{open && <ListForm list={list} itemCount={itemCount} actionsTarget={footer} onDone={() => onOpenChange(false)} />}</DialogPanel>
        <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
      </DialogPopup>
    </Dialog>
  );
}

function ListForm({ list, itemCount, actionsTarget, onDone }: { list?: WishlistView; itemCount: number; actionsTarget: HTMLElement | null; onDone: () => void }) {
  const router = useRouter();
  const askConfirm = useConfirm();
  const create = useCreateWishlist();
  const update = useUpdateWishlist();
  const remove = useDeleteWishlist();
  const start = useMemo(
    () => ({
      name: list?.name ?? "",
      description: list?.description ?? "",
      icon: list?.icon ?? WISHLIST_DEFAULT_ICON,
      color: list?.color ?? WISHLIST_DEFAULT_COLOR,
    }),
    [list],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const valid = v.name.trim().length > 0;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const busy = create.isPending || update.isPending || remove.isPending;

  const save = () => {
    if (!valid) return;
    const fields = { name: v.name.trim(), description: v.description.trim(), icon: v.icon, color: v.color };
    if (list) {
      update
        .mutateAsync({ id: list.id, input: fields })
        .then(() => {
          toastManager.add({ type: "success", title: "Changes saved" });
          onDone();
        })
        .catch(() => errorToast("Couldn't save the list", save));
    } else {
      create
        .mutateAsync(fields)
        .then((id) => {
          toastManager.add({ type: "success", title: "List created" });
          onDone();
          router.push(`/wishlists/${id}`);
        })
        .catch(() => errorToast("Couldn't create the list", save));
    }
  };

  const del = async () => {
    if (!list) return;
    const ok = await askConfirm({
      title: `Delete ${list.name}?`,
      description: itemCount ? `${itemCount} ${itemCount === 1 ? "wish goes" : "wishes go"} with it. Transactions are not touched.` : "The list is empty.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    const run = () =>
      remove
        .mutateAsync(list.id)
        .then(() => {
          toastManager.add({ type: "success", title: `${list.name} deleted` });
          onDone();
          router.push("/wishlists");
        })
        .catch(() => errorToast("Couldn't delete the list", run));
    run();
  };

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <IconTile icon={iconByName(v.icon)} color={v.color} size="lg" />
          <Input
            className="min-w-0 flex-1"
            autoComplete="off"
            placeholder="List name, e.g. Gifts"
            aria-label="Name"
            value={v.name}
            onChange={(e) => set({ name: e.target.value })}
            autoFocus={!list}
          />
        </div>
        <Input autoComplete="off" placeholder="Description · optional" aria-label="Description" value={v.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <ColourPicker value={v.color} onChange={(color) => set({ color })} />
      <IconPicker value={v.icon} color={v.color} onChange={(icon) => set({ icon })} />
      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={list ? "Save" : "Create list"}
        disabled={busy || !valid || (!!list && !dirty)}
        leading={
          list && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete list" disabled={busy} onClick={del}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}

/* ---------- shared ---------- */

function Segmented<T extends string>({ options, value, onChange, small }: { options: [T, string][]; value: T; onChange: (v: T) => void; small?: boolean }) {
  return (
    <SegmentedControl className={small ? "shrink-0" : "w-full"} size={small ? "sm" : undefined}>
      {options.map(([id, label]) => (
        <SegmentedControlItem key={id} className={small ? undefined : "flex-1"} data-checked={value === id ? "" : undefined} aria-pressed={value === id} onClick={() => onChange(id)}>
          {label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
