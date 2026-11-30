"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { mockActions, useMockData } from "@/lib/mock/store";
import type { CategoryKind } from "@/lib/mock/types";
import { t } from "@/lib/i18n";

const pad = (n: number) => String(n).padStart(2, "0");
const nowParts = () => {
  const d = new Date();
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};

/**
 * Minimal add form so the mock store can be exercised end to end.
 * Field order follows the agreed flow: account → amount → name → category.
 * The real form design is TNX-28.
 */
export function AddTransactionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const data = useMockData();
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [when, setWhen] = useState(nowParts);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setName("");
    setCategoryId(null);
    setWhen(nowParts());
  }, [open]);

  const accountItems = useMemo(() => (data?.accounts ?? []).map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` })), [data]);
  const categoryItems = useMemo(
    () => (data?.categories ?? []).filter((c) => c.kind === kind).map((c) => ({ value: c.id, label: c.name })),
    [data, kind],
  );

  const effectiveAccount = accountId ?? accountItems[0]?.value ?? null;
  const parsed = Number.parseFloat(amount.replace(",", "."));
  const valid = !!effectiveAccount && !!categoryId && Number.isFinite(parsed) && parsed > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !effectiveAccount || !categoryId) return;
    mockActions.addTransaction({
      accountId: effectiveAccount,
      kind,
      amount: Math.round(parsed * 100) / 100,
      name: name.trim() || (data?.categories.find((c) => c.id === categoryId)?.name ?? ""),
      categoryId,
      date: new Date(`${when.date}T${when.time}`).toISOString(),
    });
    toastManager.add({ title: t.tx.added, type: "success" });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup>
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{t.tx.add}</DialogTitle>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-4">
            <SegmentedControl className="w-full">
              {(["expense", "income"] as const).map((k) => (
                <SegmentedControlItem
                  key={k}
                  className="flex-1"
                  data-checked={kind === k ? "" : undefined}
                  aria-pressed={kind === k}
                  onClick={() => {
                    setKind(k);
                    setCategoryId(null);
                  }}
                >
                  {k === "expense" ? t.tx.expense : t.tx.income}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>

            <Field>
              <FieldLabel>{t.tx.account}</FieldLabel>
              <Select items={accountItems} value={effectiveAccount} onValueChange={(v) => setAccountId(v as string)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {accountItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </Field>

            <Field>
              <FieldLabel>{t.tx.amount}</FieldLabel>
              <Input
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
                required
              />
            </Field>

            <Field>
              <FieldLabel>{t.tx.name}</FieldLabel>
              <Input name="name" autoComplete="off" placeholder={t.tx.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>

            <Field>
              <FieldLabel>{t.tx.category}</FieldLabel>
              <Select items={categoryItems} value={categoryId} onValueChange={(v) => setCategoryId(v as string)}>
                <SelectTrigger>
                  <SelectValue placeholder={t.tx.category} />
                </SelectTrigger>
                <SelectPopup>
                  {categoryItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>{t.tx.date}</FieldLabel>
                <Input type="date" value={when.date} onChange={(e) => setWhen((w) => ({ ...w, date: e.target.value }))} />
              </Field>
              <Field>
                <FieldLabel>{t.tx.time}</FieldLabel>
                <Input type="time" value={when.time} onChange={(e) => setWhen((w) => ({ ...w, time: e.target.value }))} />
              </Field>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={!valid}>
              {t.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
