"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Merge, Trash2 } from "lucide-react";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { CategoryPicker } from "@/components/tinex/pickers";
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
import type { Category, CategoryType } from "@/core/models";
import { useCreateCategory, useDeleteCategory, useMergeCategory, useUpdateCategory } from "@/hooks/data";
import { CATEGORY_COLORS, iconByName, prodIconName } from "@/lib/icons";
import { categoryUsage, type FinanceData, pickableCategories } from "@/modules/finance";

const KINDS: [CategoryType, string][] = [
  ["expense", "Expense"],
  ["income", "Income"],
];

const errorToast = (title: string, retry: () => void) =>
  toastManager.add({ type: "error", title, description: "Check your connection and try again.", actionProps: { children: "Retry", onClick: retry } });

/**
 * New and Edit category — one form (C1). Prod: a modal with name, type buttons, an icon grid of
 * ~80 icons and a colour row; edit / delete icons on every card; default categories locked.
 * Here: icon preview + name in one row, kind (locked once it has transactions), colours 8 × 2,
 * a short icon grid tinted with the chosen colour. «Merge or delete» lives in the dialog and always offers to
 * move what the category holds into another one — that is also how two categories are merged.
 */
export function CategoryDialog({
  open,
  onOpenChange,
  data,
  category,
  kind,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: FinanceData;
  /** Edit mode when set. */
  category?: Category;
  /** Kind to start a new category with (the group the user came from). */
  kind?: CategoryType;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [merging, setMerging] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open && <CategoryForm data={data} category={category} kind={kind} actionsTarget={footer} onDone={() => onOpenChange(false)} onDelete={() => setMerging(true)} />}
          </DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {category && (
        <MergeCategoryDialog
          open={merging}
          onOpenChange={setMerging}
          data={data}
          category={category}
          onDone={() => {
            setMerging(false);
            onOpenChange(false);
          }}
        />
      )}
    </>
  );
}

function CategoryForm({
  data,
  category,
  kind,
  actionsTarget,
  onDone,
  onDelete,
}: {
  data: FinanceData;
  category?: Category;
  kind?: CategoryType;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const start = useMemo(
    () => ({
      name: category?.name ?? "",
      type: category?.type ?? kind ?? ("expense" as CategoryType),
      // data.categories already carry the v2 icon name (buildFinanceData).
      icon: category?.icon ?? "ShoppingCart",
      color: category?.color ?? CATEGORY_COLORS[data.categories.length % CATEGORY_COLORS.length],
    }),
    [category, kind, data.categories.length],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const used = category ? categoryUsage(data, category.id) : null;
  const lockKind = !!used && used.transactions + used.scheduled > 0;
  const name = v.name.trim();
  const taken = data.categories.some((c) => c.id !== category?.id && c.type === v.type && c.name.trim().toLowerCase() === name.toLowerCase());
  const valid = name.length > 0 && !taken;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const busy = create.isPending || update.isPending;

  const save = () => {
    if (!valid) return;
    // `iconName` for v2, `icon` a name the old app knows, so `main` keeps showing something close.
    const fields = { name, type: v.type, color: v.color, iconName: v.icon, icon: prodIconName(v.icon) };
    const run = category
      ? update.mutateAsync({ id: category.id, ...fields }).then(() => "Changes saved")
      : create.mutateAsync(fields).then(() => "Category added");
    run
      .then((title) => {
        toastManager.add({ type: "success", title });
        onDone();
      })
      .catch(() => errorToast(category ? "Couldn't save the category" : "Couldn't add the category", save));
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
      <div className="flex items-center gap-3">
        <IconTile icon={iconByName(v.icon)} color={v.color} size="lg" />
        <Input
          className="min-w-0 flex-1"
          autoComplete="off"
          placeholder="Category name"
          aria-label="Name"
          value={v.name}
          onChange={(e) => set({ name: e.target.value })}
          autoFocus={!category}
          aria-invalid={taken || undefined}
        />
      </div>
      {taken && <p className="-mt-3 text-destructive-foreground text-xs">There is already an {v.type} category with this name.</p>}

      <div>
        <FormLabel>Kind</FormLabel>
        <SegmentedControl className="w-full">
          {KINDS.map(([k, label]) => (
            <SegmentedControlItem
              key={k}
              className="flex-1"
              disabled={lockKind && k !== v.type}
              data-checked={v.type === k ? "" : undefined}
              aria-pressed={v.type === k}
              onClick={() => set({ type: k })}
            >
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        {lockKind && <p className="mt-1.5 text-muted-foreground text-xs">Can&apos;t change once the category has transactions.</p>}
      </div>

      <ColourPicker value={v.color} onChange={(color) => set({ color })} />

      <IconPicker value={v.icon} color={v.color} onChange={(icon) => set({ icon })} />

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={category ? "Save" : "Add category"}
        disabled={busy || !valid || (!!category && !dirty)}
        leading={
          category && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Merge or delete category" disabled={busy} onClick={onDelete}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Delete = merge when the category holds anything (C1 decision 01.12): pick where its transactions,
 * scheduled payments and budget go, then it is removed. Empty category → plain confirmation.
 * Replaces prod's silent delete (orphaned transactions) and «Merge duplicate categories» in Settings.
 */
export function MergeCategoryDialog({
  open,
  onOpenChange,
  data,
  category,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: FinanceData;
  category: Category;
  onDone: () => void;
}) {
  const router = useRouter();
  const remove = useDeleteCategory();
  const merge = useMergeCategory();
  const [target, setTarget] = useState<string | null>(null);
  const used = categoryUsage(data, category.id);
  const items = used.transactions + used.scheduled + (used.budget ? 1 : 0);
  const others = pickableCategories(data.categories).filter((c) => c.type === category.type && c.id !== category.id);
  const to = others.find((c) => c.id === target);
  const toHasBudget = !!to && data.budgets.some((b) => b.categoryId === to.id);
  const parts = [
    used.transactions > 0 && plural(used.transactions, "transaction"),
    used.scheduled > 0 && plural(used.scheduled, "scheduled payment"),
    used.budget && "a budget",
  ].filter((p): p is string => !!p);
  const what = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  const busy = remove.isPending || merge.isPending;

  const finish = (title: string) => {
    toastManager.add({ type: "success", title });
    onDone();
    router.push("/categories");
  };
  const del = () =>
    remove
      .mutateAsync(category.id)
      .then(() => finish(`${category.name} deleted`))
      .catch(() => errorToast("Couldn't delete the category", del));
  const mergeInto = () => {
    if (!to) return;
    merge
      .mutateAsync({ from: category.id, into: to.id })
      .then(() => finish(`${category.name} merged into ${to.name}`))
      .catch(() => errorToast("Couldn't merge the category", mergeInto));
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setTarget(null);
      }}
    >
      <AlertDialogPopup className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{items === 0 ? `Delete ${category.name}?` : `Merge ${category.name} into…`}</AlertDialogTitle>
          <AlertDialogDescription>
            {items === 0 ? "Nothing uses it. This can't be undone." : `It has ${what}. Pick where they go, then ${category.name} is removed.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {items > 0 && (
          <div className="flex flex-col gap-3 px-6 pb-2">
            {others.length === 0 ? (
              <p className="text-muted-foreground text-sm">No other {category.type} category to move them to. Add one first.</p>
            ) : (
              <CategoryPicker categories={others} value={target} onChange={setTarget} />
            )}
            {used.budget && to && (
              <p className="text-muted-foreground text-xs">
                {toHasBudget ? `${to.name} already has a budget — the ${category.name} budget is dropped.` : `The ${category.name} budget moves to ${to.name}.`}
              </p>
            )}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          {items === 0 ? (
            <Button variant="destructive" disabled={busy} onClick={del}>
              Delete
            </Button>
          ) : (
            <Button disabled={!to || busy} onClick={mergeInto}>
              <Merge />
              {to ? `Merge into ${to.name}` : "Merge"}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
