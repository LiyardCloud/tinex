"use client";

import { useId, useState } from "react";
import { ArrowDown, ChevronDown } from "lucide-react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toastManager } from "@/components/ui/toast";
import { mockActions } from "@/lib/mock/store";
import type { MockData } from "@/lib/mock/types";
import { convert } from "@/lib/rates";
import { cn } from "@/lib/utils";
import { FormActions, FormLabel, useFormSide } from "./form-actions";
import { Money } from "./money";
import { accountById, AccountPicker, AmountInput, parseAmount } from "./pickers";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Transfer with the same controls as the transaction form (TNX-44).
 * Cross-currency: received amount is editable, the loss vs market rate is shown right away.
 * Fee is folded away — rarely typed, but needed for loss analytics.
 * Always two amounts, sent and received (I4): currencies and sums can differ. Received defaults to the
 * sent sum (same currency) or the market conversion, and can be typed over.
 * Desktop: amounts and date left, accounts in the side panel (I4, liked).
 * Phones (I5): From account → amount sent → To account → amount received → date → fee;
 * the amount labels hide there, the From / To titles say it.
 */
export function TransferForm({
  data,
  onDone,
  onCancel,
  actionsTarget,
  switcher,
}: {
  /** Type switch from the dialog, shown as the first row of the left column. */
  switcher?: React.ReactNode;
  data: MockData;
  onDone?: () => void;
  onCancel?: () => void;
  /** Render the buttons into this element (dialog footer). */
  actionsTarget?: HTMLElement | null;
}) {
  const formId = useId();
  const side = useFormSide();
  const d = new Date();
  const [fromId, setFrom] = useState(data.accounts[0].id);
  const [toId, setTo] = useState(data.accounts[1].id);
  const [sent, setSent] = useState("");
  const [received, setReceived] = useState("");
  const [fee, setFee] = useState("");
  const [date, setDate] = useState(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  const [time, setTime] = useState(`${pad(d.getHours())}:${pad(d.getMinutes())}`);

  const from = accountById(data, fromId);
  const to = accountById(data, toId);
  const cross = from.currency !== to.currency;
  const sentN = parseAmount(sent);
  const market = sentN > 0 ? convert(sentN, from.currency, to.currency) : 0;
  const auto = cross ? market : sentN;
  const receivedN = received ? parseAmount(received) : auto;
  const feeN = fee ? parseAmount(fee) : 0;
  const spreadPct = cross && market ? ((receivedN - market) / market) * 100 : 0;
  const valid = sentN > 0 && receivedN > 0 && fromId !== toId && !(feeN < 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    mockActions.addTransfer({
      fromAccountId: fromId,
      toAccountId: toId,
      amountFrom: sentN,
      amountTo: Math.round(receivedN * 100) / 100,
      fee: Number.isFinite(feeN) ? feeN : 0,
      date: new Date(`${date}T${time}`).toISOString(),
    });
    toastManager.add({ title: "Transfer added", type: "success" });
    onDone?.();
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-x-8">
      <div className={cn("contents md:flex md:flex-col md:gap-5", side.left)}>
        {switcher && <div className="order-0">{switcher}</div>}
        <div className="order-2">
          <FormLabel className="hidden md:block">You send</FormLabel>
          <AmountInput value={sent} onChange={setSent} currency={from.currency} label="" autoFocus />
        </div>
        <div className="order-5">
          <FormLabel className="hidden md:block">They receive</FormLabel>
          <AmountInput value={received} onChange={setReceived} currency={to.currency} label="" placeholder={auto ? auto.toFixed(2) : "0"} />
          {sentN > 0 && (cross || (received && receivedN !== sentN)) && (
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
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel>Time</FieldLabel>
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Collapsible className="order-7">
          <CollapsibleTrigger className="group flex items-center gap-1 font-medium text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" />
            Fee {feeN > 0 && <Money amount={feeN} currency={from.currency} className="text-muted-foreground" />}
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <Field className="pt-3">
              <FieldLabel>Fee, {from.currency}</FieldLabel>
              <Input inputMode="decimal" placeholder="0" value={fee} onChange={(e) => setFee(e.target.value)} />
            </Field>
          </CollapsiblePanel>
        </Collapsible>
      </div>

      <div className={cn("contents md:flex md:flex-col md:gap-3", side.right)}>
        <div className="order-1">
          <FormLabel>From</FormLabel>
          <AccountPicker
            data={data}
            value={fromId}
            label="From account"
            onChange={(id) => {
              setFrom(id);
              if (id === toId) setTo(data.accounts.find((a) => a.id !== id)!.id);
              setReceived("");
            }}
          />
        </div>
        {/* Desktop only: on phones the From / To titles say it, the arrow just takes height (I6). */}
        <div className="order-3 hidden justify-center text-muted-foreground md:flex">
          <ArrowDown className="size-4" />
        </div>
        <div className="order-4">
          <FormLabel>To</FormLabel>
          <AccountPicker
            data={data}
            value={toId}
            exclude={fromId}
            label="To account"
            onChange={(id) => {
              setTo(id);
              setReceived("");
            }}
          />
        </div>
      </div>

      <FormActions formId={formId} target={actionsTarget} className="order-8 md:col-span-2" submitLabel="Add transfer" disabled={!valid} onCancel={onCancel} />
    </form>
  );
}
