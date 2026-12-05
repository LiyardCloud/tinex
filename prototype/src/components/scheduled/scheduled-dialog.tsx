"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { FormActions, FormLabel, useFormSide } from "@/components/tinex/form-actions";
import { accountById, AccountPicker, AmountInput, CategoryPicker, parseAmount } from "@/components/tinex/pickers";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { defaultAccount, occurrences, REPEAT_LABEL } from "@/lib/finance";
import { mockActions } from "@/lib/mock/store";
import type { CategoryKind, MockData, Repeat, ScheduledPayment } from "@/lib/mock/types";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

const REPEATS: Repeat[] = ["once", "weekly", "monthly", "yearly"];

const pad = (n: number) => String(n).padStart(2, "0");
const toInput = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date(Date.now() + 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** Local 09:00 of a yyyy-mm-dd input, as ISO. */
const fromInput = (v: string) => new Date(`${v}T09:00`).toISOString();
const short = (d: Date) => dateFmt({ day: "numeric", month: "short" }).format(d);
const withYear = (d: Date) => dateFmt({ day: "numeric", month: "short", year: "numeric" }).format(d);
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Every month on the 12th", "Every Tuesday", … — said in words under the repeat switch. */
function repeatHint(repeat: Repeat, date: Date) {
  if (repeat === "once") return `Only on ${short(date)}.`;
  if (repeat === "weekly") return `Every ${dateFmt({ weekday: "long" }).format(date)}.`;
  if (repeat === "monthly") return `Every month on the ${ordinal(date.getDate())}${date.getDate() > 28 ? " (or the last day)" : ""}.`;
  return `Every year on ${short(date)}.`;
}

/**
 * New and Edit scheduled payment — one form (S1). Prod: a sheet with Expense / Income, account cards,
 * amount + fee, description, category, tags, date and Once / Daily / Weekly / Monthly / Yearly, end date.
 * Here (decisions 01.12): no fee, tags or Daily; the same layout as Add (amount and name left, account and
 * category in the side panel); repeat in words and the next three dates as a preview. Forecast only:
 * nothing is ever executed, so there is no "Execute".
 */
export function ScheduledDialog({ open, onOpenChange, data, payment }: { open: boolean; onOpenChange: (open: boolean) => void; data: MockData; /** Edit mode when set. */ payment?: ScheduledPayment }) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-xl md:max-w-4xl [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{payment ? "Edit scheduled payment" : "New scheduled payment"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open &&
              (data.accounts.length === 0 ? (
                <p className="text-muted-foreground text-sm">Add an account first — every payment comes from one.</p>
              ) : (
                <ScheduledForm data={data} payment={payment} actionsTarget={footer} onDone={() => onOpenChange(false)} onDelete={() => setConfirm(true)} />
              ))}
          </DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {payment && (
        <DeleteScheduledDialog
          open={confirm}
          onOpenChange={setConfirm}
          payment={payment}
          onDone={() => {
            setConfirm(false);
            onOpenChange(false);
          }}
        />
      )}
    </>
  );
}

function ScheduledForm({
  data,
  payment,
  actionsTarget,
  onDone,
  onDelete,
}: {
  data: MockData;
  payment?: ScheduledPayment;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const side = useFormSide();
  const start = useMemo(
    () => ({
      kind: (payment?.kind ?? "expense") as CategoryKind,
      amount: payment ? String(payment.amount) : "",
      name: payment?.name ?? "",
      accountId: payment?.accountId ?? (defaultAccount(data) ?? data.accounts[0]).id,
      categoryId: payment?.categoryId ?? (null as string | null),
      date: toInput(payment?.nextDate),
      repeat: payment?.repeat ?? ("monthly" as Repeat),
      ends: payment?.endDate ? toInput(payment.endDate) : "",
    }),
    [payment, data],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const account = accountById(data, v.accountId);
  const categories = data.categories.filter((c) => c.kind === v.kind);
  const amount = parseAmount(v.amount);
  const first = v.date ? new Date(`${v.date}T09:00`) : null;
  const endsBeforeStart = !!v.ends && !!v.date && v.ends < v.date;
  const valid = Number.isFinite(amount) && amount > 0 && v.name.trim().length > 0 && !!v.categoryId && !!first && !endsBeforeStart;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);

  const draft: ScheduledPayment | null = first
    ? { id: "draft", kind: v.kind, name: v.name, amount: 0, accountId: v.accountId, categoryId: "", nextDate: first.toISOString(), repeat: v.repeat, endDate: v.repeat !== "once" && v.ends ? fromInput(v.ends) : undefined }
    : null;
  const preview = draft ? occurrences(draft, new Date(), new Date(Date.now() + 5 * 366 * 86_400_000), 3) : [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !v.categoryId) return;
    const fields: Omit<ScheduledPayment, "id"> = {
      kind: v.kind,
      name: v.name.trim(),
      amount,
      accountId: v.accountId,
      categoryId: v.categoryId,
      nextDate: fromInput(v.date),
      repeat: v.repeat,
      endDate: v.repeat !== "once" && v.ends ? fromInput(v.ends) : undefined,
    };
    if (payment) {
      mockActions.updateScheduled(payment.id, fields);
      toastManager.add({ title: "Changes saved", type: "success" });
    } else {
      mockActions.addScheduled(fields);
      toastManager.add({ title: "Payment scheduled", type: "success" });
    }
    onDone();
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-x-8">
      <div className={cn("contents md:flex md:flex-col md:gap-5", side.left)}>
        <SegmentedControl className="order-0 w-full">
          {(["expense", "income"] as const).map((k) => {
            const on = v.kind === k;
            return (
              <SegmentedControlItem
                key={k}
                className={cn("flex-1", on && k === "expense" && "text-expense", on && k === "income" && "text-income")}
                data-checked={on ? "" : undefined}
                aria-pressed={on}
                onClick={() => set({ kind: k, categoryId: k === v.kind ? v.categoryId : null })}
              >
                {k === "expense" ? "Expense" : "Income"}
              </SegmentedControlItem>
            );
          })}
        </SegmentedControl>
        <div className="order-1">
          <FormLabel>Amount</FormLabel>
          <AmountInput value={v.amount} onChange={(a) => set({ amount: a })} currency={account.currency} tone={v.kind} label="" autoFocus={!payment} />
        </div>
        <Field className="order-2">
          <FieldLabel>Name</FieldLabel>
          <Input autoComplete="off" placeholder="e.g. Rent, Netflix" value={v.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="order-3 flex flex-col gap-2">
          <FormLabel className="mb-0">Repeat</FormLabel>
          <SegmentedControl className="w-full">
            {REPEATS.map((r) => (
              <SegmentedControlItem key={r} className="flex-1" data-checked={v.repeat === r ? "" : undefined} aria-pressed={v.repeat === r} onClick={() => set({ repeat: r })}>
                {REPEAT_LABEL[r]}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </div>
        <div className={cn("order-3 grid gap-3", v.repeat === "once" ? "grid-cols-1" : "grid-cols-2")}>
          <Field>
            <FieldLabel>{v.repeat === "once" ? "Date" : "First payment"}</FieldLabel>
            <Input type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          {v.repeat !== "once" && (
            <Field>
              <FieldLabel>
                Ends <span className="font-normal text-muted-foreground">· optional</span>
              </FieldLabel>
              <Input type="date" value={v.ends} min={v.date} aria-invalid={endsBeforeStart || undefined} onChange={(e) => set({ ends: e.target.value })} />
            </Field>
          )}
        </div>
        {first && (
          <p className="order-3 -mt-2 text-muted-foreground text-xs">
            {endsBeforeStart ? (
              <span className="text-destructive-foreground">The end date is before the first payment.</span>
            ) : (
              <>
                {repeatHint(v.repeat, first)} {preview.length > 0 ? `Next: ${preview.map(v.repeat === "yearly" ? withYear : short).join(", ")}${v.repeat !== "once" && preview.length === 3 ? "…" : "."}` : "No dates left — it has ended."}
              </>
            )}
          </p>
        )}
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
        submitLabel={payment ? "Save" : "Schedule"}
        disabled={!valid || (!!payment && !dirty)}
        leading={
          payment && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete scheduled payment" onClick={onDelete}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}

/** Deleting touches nothing else: past transactions stay; Home, Runway and the forecast stop counting it. */
function DeleteScheduledDialog({ open, onOpenChange, payment, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; payment: ScheduledPayment; onDone: () => void }) {
  const router = useRouter();
  const remove = () => {
    mockActions.deleteScheduled(payment.id);
    toastManager.add({ title: `${payment.name} deleted`, type: "success" });
    onDone();
    router.push("/scheduled");
  };
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {payment.name}?</AlertDialogTitle>
          <AlertDialogDescription>Past transactions stay as they are. Home and Runway stop counting this payment.</AlertDialogDescription>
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
