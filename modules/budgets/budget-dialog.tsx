"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { Money } from "@/components/tinex/money";
import { AmountInput, CategoryPicker, parseAmount } from "@/components/tinex/pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import type { Currency } from "@/core/models";
import { useCreateBudget, useDeleteBudget, useUpdateBudget } from "@/hooks/data";
import { categoryAverage, type FinanceBudget, type FinanceData } from "@/modules/finance";
import { BUDGET_PERIOD_LABEL } from "./budget-row";

const PERIODS: FinanceBudget["period"][] = ["month", "week"];
const MAIN_CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];

const errorToast = (title: string, retry: () => void) =>
  toastManager.add({ type: "error", title, description: "Check your connection and try again.", actionProps: { children: "Retry", onClick: retry } });

/**
 * New and Edit budget — one form (B1). Prod: a modal with a category dropdown, four periods
 * (Daily / Weekly / Monthly / Yearly) and an amount without a currency, plus edit and delete icons on every card.
 * Here: category grid (only categories without a budget), Monthly or Weekly, amount with currency,
 * and the category's average for that period as a hint, so the limit isn't a guess. Delete lives only here.
 */
export function BudgetDialog({
  open,
  onOpenChange,
  data,
  base,
  budget,
  categoryId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: FinanceData;
  base: Currency;
  /** Edit mode when set. */
  budget?: FinanceBudget;
  /** Preselected category («Set» on the Not budgeted card). */
  categoryId?: string;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
        <DialogHeader>
          <DialogTitle>{budget ? "Edit budget" : "New budget"}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {open && <BudgetForm data={data} base={base} budget={budget} categoryId={categoryId} actionsTarget={footer} onDone={() => onOpenChange(false)} />}
        </DialogPanel>
        <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
      </DialogPopup>
    </Dialog>
  );
}

function BudgetForm({
  data,
  base,
  budget,
  categoryId,
  actionsTarget,
  onDone,
}: {
  data: FinanceData;
  base: Currency;
  budget?: FinanceBudget;
  categoryId?: string;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const askConfirm = useConfirm();
  const create = useCreateBudget();
  const update = useUpdateBudget();
  const remove = useDeleteBudget();
  // One budget per category: the grid hides categories that already have one (except this budget's own).
  const categories = useMemo(() => {
    const taken = new Set(data.budgets.filter((b) => b.id !== budget?.id).map((b) => b.categoryId));
    return data.categories.filter((c) => c.type === "expense" && !data.transferCategoryIds.has(c.id) && !taken.has(c.id));
  }, [data, budget]);
  // The three main ones plus the base and the budget's own currency, when those are something else.
  const currencies = useMemo(() => [...new Set([...MAIN_CURRENCIES, base, ...(budget ? [budget.currency] : [])])], [base, budget]);
  const start = useMemo(
    () => ({
      categoryId: budget?.categoryId ?? categoryId ?? null,
      period: budget?.period ?? ("month" as FinanceBudget["period"]),
      currency: budget?.currency ?? base,
      limit: budget ? String(budget.limit) : "",
    }),
    [budget, categoryId, base],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const limit = parseAmount(v.limit);
  const valid = !!v.categoryId && Number.isFinite(limit) && limit > 0;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const average = v.categoryId ? categoryAverage(data, v.categoryId, v.period, v.currency) : 0;
  const busy = create.isPending || update.isPending || remove.isPending;

  const save = () => {
    if (!valid || !v.categoryId) return;
    const fields = { categoryId: v.categoryId, period: v.period, currency: v.currency, amount: limit };
    const run = budget
      ? update.mutateAsync({ id: budget.id, ...fields }).then(() => "Changes saved")
      : create.mutateAsync({ input: { ...fields, startDate: new Date() }, currency: v.currency }).then(() => "Budget added");
    run
      .then((title) => {
        toastManager.add({ type: "success", title });
        onDone();
      })
      .catch(() => errorToast(budget ? "Couldn't save the budget" : "Couldn't add the budget", save));
  };

  const del = async () => {
    if (!budget) return;
    const name = data.categories.find((c) => c.id === budget.categoryId)?.name ?? "this";
    const ok = await askConfirm({
      title: `Delete the ${name} budget?`,
      description: "Transactions stay as they are. Home and Runway stop counting this limit.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    const run = () =>
      remove
        .mutateAsync(budget.id)
        .then(() => {
          toastManager.add({ type: "success", title: `${name} budget deleted` });
          onDone();
          router.push("/budgets");
        })
        .catch(() => errorToast("Couldn't delete the budget", run));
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
                    <Button type="button" variant="link" size="xs" className="h-auto p-0 text-primary text-xs sm:h-auto" onClick={() => set({ limit: String(Math.ceil(average / 100) * 100) })}>
                      Use it
                    </Button>
                  </>
                )}
              </>
            ) : (
              v.categoryId && "No spending here in the last 3 months."
            )}
          </p>
          <Segmented options={currencies.map((c) => [c, c])} value={v.currency} onChange={(currency) => set({ currency })} small />
        </div>
      </div>

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={budget ? "Save" : "Add budget"}
        disabled={busy || !valid || (!!budget && !dirty)}
        leading={
          budget && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete budget" disabled={busy} onClick={del}>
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
