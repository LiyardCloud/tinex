"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { AmountInput, CategoryPicker, parseAmount } from "@/components/tinex/pickers";
import { ColourPicker, IconPicker } from "@/components/tinex/style-pickers";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { wishRunway } from "@/lib/finance";
import { iconByName } from "@/lib/icons";
import { mockActions } from "@/lib/mock/store";
import type { Currency, MockData, Wishlist, WishlistItem, WishStatus } from "@/lib/mock/types";
import { usePrefs } from "@/lib/prefs";
import { convert } from "@/lib/rates";

const CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];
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

const months = (n: number) => `${n.toFixed(1)} mo`;

/* ---------- item ---------- */

/**
 * New and Edit wish (W1). Prod: a modal with name, amount, currency, category dropdown and a
 * "Mark as confirmed (planning to buy soon)" checkbox; a separate edit modal.
 * Here: one form — price with currency, name, shop link, status Wish / Confirmed / Bought
 * (decision 01.12: prod Confirmed kept, Bought added), the list when there are several,
 * and what buying it does to Runway. No category (decision 01.12). The list is picked from
 * cards with the list's icon and colour, like categories (W1 rev2).
 */
export function WishItemDialog({
  open,
  onOpenChange,
  data,
  item,
  listId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: MockData;
  /** Edit mode when set. */
  item?: WishlistItem;
  /** The list a new item goes to (and the current list of an edited one). */
  listId: string;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{item ? "Edit wish" : "New wish"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open && <ItemForm data={data} item={item} listId={listId} actionsTarget={footer} onDone={() => onOpenChange(false)} onDelete={() => setConfirm(true)} />}
          </DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {item && (
        <Confirm
          open={confirm}
          onOpenChange={setConfirm}
          title={`Delete ${item.name}?`}
          description="It disappears from the list. Nothing else changes."
          onConfirm={() => {
            mockActions.deleteWishItem(item.id);
            toastManager.add({ title: `${item.name} deleted`, type: "success" });
            setConfirm(false);
            onOpenChange(false);
          }}
        />
      )}
    </>
  );
}

function ItemForm({
  data,
  item,
  listId,
  actionsTarget,
  onDone,
  onDelete,
}: {
  data: MockData;
  item?: WishlistItem;
  listId: string;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const { baseCurrency: base } = usePrefs();
  const start = useMemo(
    () => ({
      name: item?.name ?? "",
      price: item ? String(item.price) : "",
      currency: item?.currency ?? base,
      url: item?.url ?? "",
      status: item?.status ?? ("wish" as WishStatus),
      listId,
    }),
    [item, listId, base],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const price = parseAmount(v.price);
  const url = v.url.trim();
  const urlOk = !url || /^https?:\/\/\S+\.\S+/.test(url);
  const valid = v.name.trim().length > 0 && Number.isFinite(price) && price > 0 && urlOk;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const impact = Number.isFinite(price) && price > 0 && v.status !== "bought" ? wishRunway(data, base, convert(price, v.currency, base)) : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const fields = { name: v.name.trim(), price, currency: v.currency, status: v.status, url: url || undefined };
    if (item) {
      mockActions.updateWishItem(item.id, fields, v.listId);
      toastManager.add({ title: "Changes saved", type: "success" });
    } else {
      mockActions.addWishItem(v.listId, fields);
      toastManager.add({ title: "Wish added", type: "success" });
    }
    onDone();
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <AmountInput value={v.price} onChange={(p) => set({ price: p })} currency={v.currency} label="Price" autoFocus={!item} />
        <div className="mt-2 flex justify-end">
          <Segmented options={CURRENCIES.map((c) => [c, c])} value={v.currency} onChange={(currency) => set({ currency })} small />
        </div>
      </div>

      <Input autoComplete="off" placeholder="What do you want? e.g. Standing desk" aria-label="Name" value={v.name} onChange={(e) => set({ name: e.target.value })} />

      <div>
        <Input type="url" inputMode="url" autoComplete="off" placeholder="Shop link · optional" aria-label="Shop link" value={v.url} onChange={(e) => set({ url: e.target.value })} aria-invalid={!urlOk || undefined} />
        {!urlOk && <p className="mt-1.5 text-destructive-foreground text-xs">A link starts with https://</p>}
      </div>

      <div>
        <FormLabel>Status</FormLabel>
        <Segmented options={STATUSES} value={v.status} onChange={(status) => set({ status })} />
        <p className="mt-1.5 text-muted-foreground text-xs">{STATUS_HINT[v.status]}</p>
        {impact && (
          <p className="mt-1 text-muted-foreground text-xs">
            Buying it: Runway {months(impact.before)} → <span className={impact.short ? "text-destructive-foreground" : "text-foreground"}>{months(impact.after)}</span>
          </p>
        )}
      </div>

      {data.wishlists.length > 1 && (
        <div>
          <FormLabel>List</FormLabel>
          <CategoryPicker categories={data.wishlists} value={v.listId} onChange={(listId) => set({ listId })} label="List" />
        </div>
      )}

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={item ? "Save" : "Add wish"}
        disabled={!valid || (!!item && !dirty)}
        leading={
          item && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete wish" onClick={onDelete}>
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
export function WishlistDialog({ open, onOpenChange, list }: { open: boolean; onOpenChange: (open: boolean) => void; list?: Wishlist }) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{list ? "Edit list" : "New list"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>{open && <ListForm list={list} actionsTarget={footer} onDone={(id) => (onOpenChange(false), !list && id && router.push(`/wishlists/${id}`))} onDelete={() => setConfirm(true)} />}</DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {list && (
        <Confirm
          open={confirm}
          onOpenChange={setConfirm}
          title={`Delete ${list.name}?`}
          description={list.items.length ? `${list.items.length} ${list.items.length === 1 ? "wish goes" : "wishes go"} with it. Transactions are not touched.` : "The list is empty."}
          onConfirm={() => {
            mockActions.deleteWishlist(list.id);
            toastManager.add({ title: `${list.name} deleted`, type: "success" });
            setConfirm(false);
            onOpenChange(false);
            router.push("/wishlists");
          }}
        />
      )}
    </>
  );
}

function ListForm({ list, actionsTarget, onDone, onDelete }: { list?: Wishlist; actionsTarget: HTMLElement | null; onDone: (id?: string) => void; onDelete: () => void }) {
  const start = useMemo(
    () => ({ name: list?.name ?? "", description: list?.description ?? "", icon: list?.icon ?? "Gift", color: list?.color ?? "#ec4899" }),
    [list],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const valid = v.name.trim().length > 0;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const fields = { name: v.name.trim(), description: v.description.trim() || undefined, icon: v.icon, color: v.color };
    if (list) {
      mockActions.updateWishlist(list.id, fields);
      toastManager.add({ title: "Changes saved", type: "success" });
      onDone();
    } else {
      const id = mockActions.addWishlist(fields);
      toastManager.add({ title: "List created", type: "success" });
      onDone(id);
    }
  };
  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <IconTile icon={iconByName(v.icon)} color={v.color} size="lg" />
          <Input className="min-w-0 flex-1" autoComplete="off" placeholder="List name, e.g. Gifts" aria-label="Name" value={v.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!list} />
        </div>
        <Input autoComplete="off" placeholder="Description · optional" aria-label="Description" value={v.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <ColourPicker value={v.color} onChange={(color) => set({ color })} />
      <IconPicker value={v.icon} color={v.color} onChange={(icon) => set({ icon })} />
      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={list ? "Save" : "Create list"}
        disabled={!valid || (!!list && !dirty)}
        leading={
          list && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete list" onClick={onDelete}>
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

function Confirm({ open, onOpenChange, title, description, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; onConfirm: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="destructive" onClick={onConfirm}>
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
