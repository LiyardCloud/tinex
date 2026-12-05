"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { mockActions } from "@/lib/mock/store";
import type { CategoryKind, MockData, Transaction } from "@/lib/mock/types";
import { defaultAccount } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { FormActions, FormLabel, useFormSide } from "./form-actions";
import { accountById, AccountPicker, AmountInput, CategoryPicker, parseAmount } from "./pickers";

const pad = (n: number) => String(n).padStart(2, "0");
const splitDate = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};

/**
 * One form for Add and Edit (prod had two different ones — TNX-41).
 * Order (brainstorm I2): amount → name → date/time → account → category. No name suggestions.
 * Desktop: two columns — amount, name, date left (main); account and category right in a side panel, tops aligned.
 * `kind` from the parent hides the inner Expense/Income switch (the add dialog has one switch for all three types).
 * No tags, merchant, notes or fee. Edit saves only on Save; nothing autosaves.
 */
export function TransactionForm({
  data,
  initial,
  defaultAccountId,
  onDone,
  onCancel,
  className,
  kind: kindProp,
  actionsTarget,
  switcher,
}: {
  /** Type switch from the dialog, shown as the first row of the left column. */
  switcher?: React.ReactNode;
  /** Render the buttons into this element (dialog footer). */
  actionsTarget?: HTMLElement | null;
  data: MockData;
  kind?: CategoryKind;
  /** Edit mode when set. */
  initial?: Transaction;
  defaultAccountId?: string;
  onDone?: () => void;
  onCancel?: () => void;
  className?: string;
}) {
  const start = useMemo(
    () => ({
      kind: (initial?.kind ?? "expense") as CategoryKind,
      accountId: initial?.accountId ?? defaultAccountId ?? (defaultAccount(data) ?? data.accounts[0]).id,
      amount: initial ? String(initial.amount) : "",
      name: initial?.name ?? "",
      categoryId: initial?.categoryId ?? null,
      ...splitDate(initial?.date),
    }),
    [initial, defaultAccountId, data.accounts],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  useEffect(() => {
    if (kindProp) setV((s) => (s.kind === kindProp ? s : { ...s, kind: kindProp, categoryId: null }));
  }, [kindProp]);

  const account = accountById(data, v.accountId);
  const amount = parseAmount(v.amount);
  const categories = data.categories.filter((c) => c.kind === v.kind);
  const valid = amount > 0 && !!v.categoryId;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const formId = useId();
  const side = useFormSide();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !v.categoryId) return;
    const payload = {
      accountId: v.accountId,
      kind: v.kind,
      amount,
      name: v.name.trim() || data.categories.find((c) => c.id === v.categoryId)!.name,
      categoryId: v.categoryId,
      date: new Date(`${v.date}T${v.time}`).toISOString(),
    };
    if (initial) {
      mockActions.updateTransaction(initial.id, payload);
      toastManager.add({ title: "Changes saved", type: "success" });
    } else {
      mockActions.addTransaction(payload);
      toastManager.add({ title: "Transaction added", type: "success" });
    }
    onDone?.();
  };

  const remove = () => {
    if (!initial) return;
    const removed = initial;
    mockActions.deleteTransaction(removed.id);
    // G1: the toast offers a way back.
    toastManager.add({ title: "Transaction deleted", description: removed.name, type: "success", actionProps: { children: "Undo", onClick: () => mockActions.restoreTransaction(removed) } });
    onDone?.();
  };

  return (
    <form id={formId} onSubmit={submit} className={cn("flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-x-8", className)}>
      {!kindProp && (
        <SegmentedControl className="order-0 w-full md:col-span-2">
          {(["expense", "income"] as const).map((k) => (
            <SegmentedControlItem key={k} className="flex-1" data-checked={v.kind === k ? "" : undefined} aria-pressed={v.kind === k} onClick={() => set({ kind: k, categoryId: null })}>
              {k === "expense" ? "Expense" : "Income"}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      )}

      {/* Left column on desktop; on phones its children join the main column and `order` interleaves them. */}
      <div className={cn("contents md:flex md:flex-col md:gap-5", side.left)}>
        {switcher && <div className="order-0">{switcher}</div>}
        <div className="order-1">
          <FormLabel>Amount</FormLabel>
          <AmountInput value={v.amount} onChange={(amount) => set({ amount })} currency={account.currency} tone={v.kind} label="" autoFocus={!initial} />
        </div>
        <Field className="order-2">
          <FieldLabel>Name</FieldLabel>
          <Input autoComplete="off" placeholder="e.g. Silpo" value={v.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="order-3 grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel>Date</FieldLabel>
            <Input type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Time</FieldLabel>
            <Input type="time" value={v.time} onChange={(e) => set({ time: e.target.value })} />
          </Field>
        </div>
      </div>

      <div className={cn("contents md:flex md:flex-col md:gap-5", side.right)}>
        <div className="order-4">
          <FormLabel>Account</FormLabel>
          <AccountPicker data={data} value={v.accountId} onChange={(id) => set({ accountId: id })} />
        </div>
        <div className="order-5">
          <FormLabel>Category</FormLabel>
          <CategoryPicker categories={categories} value={v.categoryId} onChange={(id) => set({ categoryId: id })} />
        </div>
      </div>

      <FormActions
        formId={formId}
        target={actionsTarget}
        className="order-6 md:col-span-2"
        submitLabel={initial ? "Save" : v.kind === "income" ? "Add income" : "Add expense"}
        disabled={!valid || (!!initial && !dirty)}
        onCancel={() => {
          setV(start);
          onCancel?.();
        }}
        leading={
          initial && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete transaction" onClick={remove}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}
