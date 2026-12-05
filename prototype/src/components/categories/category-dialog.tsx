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
import { categoryUsage } from "@/lib/finance";
import { CATEGORY_COLORS, iconByName } from "@/lib/icons";
import { mockActions } from "@/lib/mock/store";
import type { Category, CategoryKind, MockData } from "@/lib/mock/types";

const KINDS: [CategoryKind, string][] = [
  ["expense", "Expense"],
  ["income", "Income"],
];

/**
 * New and Edit category — one form (C1). Prod: a modal with name, type buttons, an icon grid of
 * ~160 icons and a colour row; edit / delete icons on every card; system and default categories locked.
 * Here: name, kind (locked once it has transactions), a short icon grid tinted with the chosen colour,
 * colour swatches and a live preview. Delete lives in the dialog and always offers to move what the
 * category holds into another one — that is also how two categories are merged.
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
  data: MockData;
  /** Edit mode when set. */
  category?: Category;
  /** Kind to start a new category with (the group the user came from). */
  kind?: CategoryKind;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open && <CategoryForm data={data} category={category} kind={kind} actionsTarget={footer} onDone={() => onOpenChange(false)} onDelete={() => setConfirm(true)} />}
          </DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {category && (
        <DeleteCategoryDialog
          open={confirm}
          onOpenChange={setConfirm}
          data={data}
          category={category}
          onDone={() => {
            setConfirm(false);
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
  data: MockData;
  category?: Category;
  kind?: CategoryKind;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const start = useMemo(
    () => ({
      name: category?.name ?? "",
      kind: category?.kind ?? kind ?? ("expense" as CategoryKind),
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
  const taken = data.categories.some((c) => c.id !== category?.id && c.kind === v.kind && c.name.trim().toLowerCase() === name.toLowerCase());
  const valid = name.length > 0 && !taken;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const fields = { name, kind: v.kind, icon: v.icon, color: v.color };
    if (category) {
      mockActions.updateCategory(category.id, fields);
      toastManager.add({ title: "Changes saved", type: "success" });
    } else {
      mockActions.addCategory(fields);
      toastManager.add({ title: "Category added", type: "success" });
    }
    onDone();
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <IconTile icon={iconByName(v.icon)} color={v.color} size="lg" />
        <Input className="min-w-0 flex-1" autoComplete="off" placeholder="Category name" aria-label="Name" value={v.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!category} aria-invalid={taken || undefined} />
      </div>
      {taken && <p className="-mt-3 text-destructive-foreground text-xs">There is already a {v.kind} category with this name.</p>}

      <div>
        <FormLabel>Kind</FormLabel>
        <SegmentedControl className="w-full">
          {KINDS.map(([k, label]) => (
            <SegmentedControlItem key={k} className="flex-1" disabled={lockKind && k !== v.kind} data-checked={v.kind === k ? "" : undefined} aria-pressed={v.kind === k} onClick={() => set({ kind: k })}>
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
        disabled={!valid || (!!category && !dirty)}
        leading={
          category && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Merge or delete category" onClick={onDelete}>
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
 * scheduled payments and budget go, then it is removed. Empty category → plain confirm.
 * Replaces prod's silent delete (orphaned transactions) and the "Merge duplicate categories" button in Settings.
 */
export function DeleteCategoryDialog({
  open,
  onOpenChange,
  data,
  category,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: MockData;
  category: Category;
  onDone: () => void;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);
  const used = categoryUsage(data, category.id);
  const items = used.transactions + used.scheduled + (used.budget ? 1 : 0);
  const others = data.categories.filter((c) => c.kind === category.kind && c.id !== category.id);
  const to = others.find((c) => c.id === target);
  const toHasBudget = !!to && data.budgets.some((b) => b.categoryId === to.id);
  const parts = [used.transactions && plural(used.transactions, "transaction"), used.scheduled && plural(used.scheduled, "scheduled payment"), used.budget && "a budget"].filter(Boolean) as string[];
  const what = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];

  const finish = (title: string) => {
    toastManager.add({ title, type: "success" });
    onDone();
    router.push("/categories");
  };
  const remove = () => {
    mockActions.deleteCategory(category.id);
    finish(`${category.name} deleted`);
  };
  const merge = () => {
    if (!to) return;
    mockActions.deleteCategory(category.id, to.id);
    finish(`${category.name} merged into ${to.name}`);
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
              <p className="text-muted-foreground text-sm">No other {category.kind} category to move them to. Add one first.</p>
            ) : (
              <CategoryPicker categories={others} value={target} onChange={setTarget} />
            )}
            {used.budget && to && (
              <p className="text-muted-foreground text-xs">{toHasBudget ? `${to.name} already has a budget — the ${category.name} budget is dropped.` : `The ${category.name} budget moves to ${to.name}.`}</p>
            )}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          {items === 0 ? (
            <Button variant="destructive" onClick={remove}>
              Delete
            </Button>
          ) : (
            <Button disabled={!to} onClick={merge}>
              <Merge />
              {to ? `Merge into ${to.name}` : "Merge"}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
