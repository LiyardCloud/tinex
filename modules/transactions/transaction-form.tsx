"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormActions, FormLabel, useFormSide } from "@/components/tinex/form-actions";
import { accountById, AccountPicker, AmountInput, CategoryPicker, parseAmount } from "@/components/tinex/pickers";
import { cn } from "@/lib/utils";
import { type FinanceData, type FinanceTx, pickableCategories } from "@/modules/finance";
import { pickerAccounts, splitDate, startAccountId } from "./form-logic";

export type TxKind = "expense" | "income";

export interface TxPayload {
  accountId: string;
  type: TxKind;
  amount: number;
  description: string;
  categoryId: string;
  date: Date;
}

/**
 * One form for Add and Edit (prod had a separate edit page with autosave — TNX-41).
 * Order (I2): amount → name → date/time → account → category. No tags, merchant, notes or fee.
 * Desktop: amount, name, date left; account and category in the side panel, tops aligned (I4/I6).
 * The type comes from the dialog switch. Edit saves only on Save.
 */
export function TransactionForm({
  data,
  kind,
  initial,
  defaultAccountId,
  onSubmit,
  onDelete,
  busy,
  actionsTarget,
  switcher,
}: {
  data: FinanceData;
  kind: TxKind;
  /** Edit mode when set. */
  initial?: FinanceTx;
  defaultAccountId?: string;
  onSubmit: (payload: TxPayload) => void;
  onDelete?: () => void;
  busy?: boolean;
  /** Render the buttons into this element (dialog footer). */
  actionsTarget?: HTMLElement | null;
  /** Type switch from the dialog, the first row of the left column. */
  switcher?: React.ReactNode;
}) {
  const accounts = useMemo(() => pickerAccounts(data, undefined, [initial?.accountId]), [data, initial?.accountId]);
  // The form starts once per open (the dialog remounts it with a new key).
  const [start] = useState(() => ({
    kind: initial?.type ?? kind,
    accountId: initial?.accountId ?? startAccountId(data, accounts, defaultAccountId),
    amount: initial ? String(initial.amount) : "",
    name: initial?.description ?? "",
    categoryId: (initial?.categoryId ?? null) as string | null,
    ...splitDate(initial?.date),
  }));
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  useEffect(() => {
    setV((s) => (s.kind === kind ? s : { ...s, kind, categoryId: null }));
  }, [kind]);

  const account = accountById(accounts, v.accountId);
  const amount = parseAmount(v.amount);
  const categories = pickableCategories(data.categories).filter((c) => c.type === v.kind);
  const valid = amount > 0 && !!v.categoryId && !!v.date && !!v.time;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const formId = useId();
  const side = useFormSide();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !v.categoryId || busy) return;
    onSubmit({
      accountId: v.accountId,
      type: v.kind,
      amount,
      description: v.name.trim() || categories.find((c) => c.id === v.categoryId)?.name || "",
      categoryId: v.categoryId,
      date: new Date(`${v.date}T${v.time}`),
    });
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-x-8">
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
          <AccountPicker accounts={accounts} value={v.accountId} onChange={(id) => set({ accountId: id })} />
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
        disabled={!valid || busy || (!!initial && !dirty)}
        leading={
          initial &&
          onDelete && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete transaction" disabled={busy} onClick={onDelete}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}
