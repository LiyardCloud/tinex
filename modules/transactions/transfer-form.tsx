"use client";

import { useId, useMemo, useState } from "react";
import { ArrowDown, ChevronDown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldLabel } from "@/components/ui/field";
import { DateField, TimeField } from "@/components/tinex/date-field";
import { Input } from "@/components/ui/input";
import { FormActions, FormLabel, useFormSide } from "@/components/tinex/form-actions";
import { Money } from "@/components/tinex/money";
import { accountById, AccountPicker, AmountInput, parseAmount } from "@/components/tinex/pickers";
import { cn } from "@/lib/utils";
import { type FinanceData, marketRateOf, round2, type TransferView } from "@/modules/finance";
import { autoReceived, pickerAccounts, splitDate, startAccountId } from "./form-logic";

export interface TransferPayload {
  fromId: string;
  toId: string;
  amountFrom: number;
  amountTo: number;
  fee: number;
  date: Date;
}

const asText = (n?: number) => (n ? String(n) : "");

/**
 * Transfer with the same controls as the transaction form (TNX-44); Add and Edit (05.12) share it.
 * Always two amounts, sent and received (I4): «They receive» defaults to the sent sum (one currency) or the
 * market conversion and can be typed over; below it «Difference» (one currency) or the rate vs market.
 * Fee is folded away and only exists here. Desktop: amounts and date left, From / To in the side panel with
 * an arrow; phones (I5/I6): From → amount → To → amount → date → fee, no arrow.
 */
export function TransferForm({
  data,
  initial,
  defaultFromId,
  onSubmit,
  onDelete,
  busy,
  actionsTarget,
  switcher,
}: {
  data: FinanceData;
  /** Edit mode when set (both legs present). */
  initial?: TransferView;
  defaultFromId?: string;
  onSubmit: (payload: TransferPayload) => void;
  onDelete?: () => void;
  busy?: boolean;
  actionsTarget?: HTMLElement | null;
  switcher?: React.ReactNode;
}) {
  const formId = useId();
  const side = useFormSide();
  const accounts = useMemo(() => pickerAccounts(data, undefined, [initial?.fromAccountId, initial?.toAccountId]), [data, initial?.fromAccountId, initial?.toAccountId]);
  const [start] = useState(() => {
    const fromId = initial?.fromAccountId ?? startAccountId(data, accounts, defaultFromId);
    return {
      fromId,
      toId: initial?.toAccountId ?? accounts.find((a) => a.id !== fromId)?.id ?? "",
      sent: asText(initial?.amountFrom),
      received: asText(initial?.amountTo),
      fee: asText(initial?.fee),
      ...splitDate(initial?.date),
    };
  });
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));

  const from = accountById(accounts, v.fromId);
  const to = accountById(accounts, v.toId);
  const cross = from.currency !== to.currency;
  const sentN = parseAmount(v.sent);
  const auto = autoReceived(data.rates, sentN, from.currency, to.currency);
  const receivedN = v.received ? parseAmount(v.received) : auto;
  const feeN = v.fee ? parseAmount(v.fee) : 0;
  const market = cross && sentN > 0 ? sentN * marketRateOf(data.rates, from.currency, to.currency) : 0;
  const spreadPct = market ? ((receivedN - market) / market) * 100 : 0;
  const valid = sentN > 0 && receivedN > 0 && v.fromId !== v.toId && feeN >= 0 && !!v.date && !!v.time;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    onSubmit({
      fromId: v.fromId,
      toId: v.toId,
      amountFrom: sentN,
      amountTo: round2(receivedN),
      fee: Number.isFinite(feeN) ? feeN : 0,
      date: new Date(`${v.date}T${v.time}`),
    });
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-x-8">
      <div className={cn("contents md:flex md:flex-col md:gap-5", side.left)}>
        {switcher && <div className="order-0">{switcher}</div>}
        <div className="order-2">
          <FormLabel className="hidden md:block">You send</FormLabel>
          <AmountInput value={v.sent} onChange={(sent) => set({ sent })} currency={from.currency} label="" autoFocus={!initial} />
        </div>
        <div className="order-5">
          <FormLabel className="hidden md:block">They receive</FormLabel>
          <AmountInput value={v.received} onChange={(received) => set({ received })} currency={to.currency} label="" placeholder={auto ? auto.toFixed(2) : "0"} />
          {sentN > 0 && (cross || (v.received && receivedN !== sentN)) && (
            <p className={cn("mt-1.5 text-center text-xs", spreadPct < -0.05 ? "text-warning-foreground" : "text-muted-foreground")}>
              {cross ? (
                <>
                  Market: <Money amount={market} currency={to.currency} />
                  {spreadPct < -0.05 ? ` · you lose ${Math.abs(spreadPct).toFixed(1)}%` : " · at market rate"}
                </>
              ) : (
                <>
                  Difference: <Money amount={receivedN - sentN} currency={to.currency} sign="always" />
                </>
              )}
            </p>
          )}
        </div>
        <div className="order-6 grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel>Date</FieldLabel>
            <DateField aria-label="Date" value={v.date} onChange={(date) => set({ date })} />
          </Field>
          <Field>
            <FieldLabel>Time</FieldLabel>
            <TimeField aria-label="Time" value={v.time} onChange={(time) => set({ time })} />
          </Field>
        </div>
        <Collapsible className="order-7" defaultOpen={feeN > 0}>
          <CollapsibleTrigger className="group flex items-center gap-1 font-medium text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" />
            Fee {feeN > 0 && <Money amount={feeN} currency={from.currency} className="text-muted-foreground" />}
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <Field className="pt-3">
              <FieldLabel>Fee, {from.currency}</FieldLabel>
              <Input inputMode="decimal" placeholder="0" value={v.fee} onChange={(e) => set({ fee: e.target.value.replace(/[^\d.,]/g, "") })} />
            </Field>
          </CollapsiblePanel>
        </Collapsible>
      </div>

      <div className={cn("contents md:flex md:flex-col md:gap-3", side.right)}>
        <div className="order-1">
          <FormLabel>From</FormLabel>
          <AccountPicker
            accounts={accounts}
            value={v.fromId}
            label="From account"
            onChange={(id) => set({ fromId: id, received: "", ...(id === v.toId ? { toId: accounts.find((a) => a.id !== id)?.id ?? "" } : {}) })}
          />
        </div>
        {/* Desktop only: on phones the From / To titles say it, the arrow just takes height (I6). */}
        <div className="order-3 hidden justify-center text-muted-foreground md:flex">
          <ArrowDown className="size-4" />
        </div>
        <div className="order-4">
          <FormLabel>To</FormLabel>
          <AccountPicker accounts={accounts} value={v.toId} exclude={v.fromId} label="To account" onChange={(id) => set({ toId: id, received: "" })} />
        </div>
      </div>

      <FormActions
        formId={formId}
        target={actionsTarget}
        className="order-8 md:col-span-2"
        submitLabel={initial ? "Save" : "Add transfer"}
        disabled={!valid || busy || (!!initial && !dirty)}
        leading={
          initial &&
          onDelete && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete transfer" disabled={busy} onClick={onDelete}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}
