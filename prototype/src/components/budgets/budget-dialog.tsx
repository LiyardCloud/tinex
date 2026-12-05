"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { Money } from "@/components/tinex/money";
import { AmountInput, CategoryPicker, parseAmount } from "@/components/tinex/pickers";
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
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { BUDGET_PERIOD_LABEL, categoryAverage } from "@/lib/finance";
import { mockActions } from "@/lib/mock/store";
import type { Budget, Currency, MockData } from "@/lib/mock/types";
import { usePrefs } from "@/lib/prefs";

const PERIODS: Budget["period"][] = ["month", "week"];
const CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];

/**
 * New and Edit budget — one form (B1). Prod: a sheet with a category dropdown, four periods
 * (Daily / Weekly / Monthly / Yearly) and an amount in the base currency, plus a separate edit modal.
 * Here: category grid (only categories without a budget), Monthly or Weekly, amount with currency,
 * and the category's average for that period as a hint, so the limit isn't a guess.
 */
export function BudgetDialog({
  open,
  onOpenChange,
  data,
  budget,
  categoryId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: MockData;
  /** Edit mode when set. */
  budget?: Budget;
  /** Preselected category ("Set a budget" from the Not budgeted card). */
  categoryId?: string;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{budget ? "Edit budget" : "New budget"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open && <BudgetForm data={data} budget={budget} categoryId={categoryId} actionsTarget={footer} onDone={() => onOpenChange(false)} onDelete={() => setConfirm(true)} />}
          </DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {budget && (
        <DeleteBudgetDialog
          open={confirm}
          onOpenChange={setConfirm}
          data={data}
          budget={budget}
          onDone={() => {
            setConfirm(false);
            onOpenChange(false);
          }}
        />
      )}
    </>
  );
}

function BudgetForm({
  data,
  budget,
  categoryId,
  actionsTarget,
  onDone,
  onDelete,
}: {
  data: MockData;
  budget?: Budget;
  categoryId?: string;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const { baseCurrency } = usePrefs();
  // One budget per category: the grid hides categories that already have one (except this budget's own).
  const categories = useMemo(() => {
    const taken = new Set(data.budgets.filter((b) => b.id !== budget?.id).map((b) => b.categoryId));
    return data.categories.filter((c) => c.kind === "expense" && !taken.has(c.id));
  }, [data, budget]);
  const start = useMemo(
    () => ({
      categoryId: budget?.categoryId ?? categoryId ?? null,
      period: budget?.period ?? ("month" as Budget["period"]),
      currency: budget?.currency ?? baseCurrency,
      limit: budget ? String(budget.limit) : "",
    }),
    [budget, categoryId, baseCurrency],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const limit = parseAmount(v.limit);
  const valid = !!v.categoryId && Number.isFinite(limit) && limit > 0;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const average = v.categoryId ? categoryAverage(data, v.categoryId, v.period, v.currency) : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !v.categoryId) return;
    const fields = { categoryId: v.categoryId, period: v.period, currency: v.currency, limit };
    if (budget) {
      mockActions.updateBudget(budget.id, fields);
      toastManager.add({ title: "Changes saved", type: "success" });
    } else {
      mockActions.addBudget(fields);
      toastManager.add({ title: "Budget added", type: "success" });
    }
    onDone();
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <FormLabel>Category</FormLabel>
        {categories.length === 0 ? (
          <p className="text-muted-foreground text-sm">Every expense category already has a budget.</p>
        ) : (
          <CategoryPicker categories={categories} value={v.categoryId} onChange={(id) => set({ categoryId: id })} />
        )}
      </div>

      <div>
        <FormLabel>Period</FormLabel>
        <Segmented options={PERIODS.map((p) => [p, BUDGET_PERIOD_LABEL[p]])} value={v.period} onChange={(period) => set({ period })} />
        <p className="mt-1.5 text-muted-foreground text-xs">{v.period === "week" ? "Monday to Sunday, starts over every week." : "Calendar month, starts over on the 1st."}</p>
      </div>

      <div>
        <FormLabel>Limit</FormLabel>
        <AmountInput value={v.limit} onChange={(l) => set({ limit: l })} currency={v.currency} label="" />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-muted-foreground text-xs">
            {average > 0 ? (
              <>
                You spend ~<Money amount={average} currency={v.currency} whole /> a {v.period} here
                {!budget && (
                  <>
                    {" · "}
                    <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => set({ limit: String(Math.ceil(average / 100) * 100) })}>
                      Use it
                    </button>
                  </>
                )}
              </>
            ) : (
              v.categoryId && "No spending here in the last 3 months."
            )}
          </p>
          <Segmented options={CURRENCIES.map((c) => [c, c])} value={v.currency} onChange={(currency) => set({ currency })} small />
        </div>
      </div>

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={budget ? "Save" : "Add budget"}
        disabled={!valid || (!!budget && !dirty)}
        leading={
          budget && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete budget" onClick={onDelete}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}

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

/** Deleting a budget touches nothing else: transactions stay, Home and Runway stop counting it. */
function DeleteBudgetDialog({ open, onOpenChange, data, budget, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; data: MockData; budget: Budget; onDone: () => void }) {
  const router = useRouter();
  const name = data.categories.find((c) => c.id === budget.categoryId)?.name ?? "this";
  const remove = () => {
    mockActions.deleteBudget(budget.id);
    toastManager.add({ title: `${name} budget deleted`, type: "success" });
    onDone();
    router.push("/budgets");
  };
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete the {name} budget?</AlertDialogTitle>
          <AlertDialogDescription>Transactions stay as they are. Home and Runway stop counting this limit.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="destructive" onClick={remove}>
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
