"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { AmountInput, parseAmount } from "@/components/tinex/pickers";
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
import { Switch } from "@/components/ui/switch";
import { toastManager } from "@/components/ui/toast";
import { accountUsage } from "@/lib/finance";
import { ACCOUNT_TYPE_ICON, ACCOUNT_TYPE_LABEL } from "@/lib/icons";
import { accountBalance, mockActions } from "@/lib/mock/store";
import type { Account, AccountType, Currency, MockData } from "@/lib/mock/types";
import { convert } from "@/lib/rates";
import { cn } from "@/lib/utils";

const TYPES: AccountType[] = ["bank", "cash", "credit", "investment", "other"];
const CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];
const COLORS = ["#6366f1", "#10b981", "#0ea5e9", "#a855f7", "#ec4899", "#64748b"];

/**
 * Add and Edit account — one form (A1). Replaces prod's Add modal, the "Account settings" card,
 * the type sheet and "Mark saving" on the account page.
 * Type and the Savings switch are separate (A1 decision 01.12): type is what the account is,
 * Savings is whether its money counts as available.
 * The amount is the current balance; on edit it adjusts the starting balance so history stays as it is.
 */
export function AccountDialog({
  open,
  onOpenChange,
  data,
  account,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: MockData;
  /** Edit mode when set. */
  account?: Account;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{account ? "Edit account" : "New account"}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open && <AccountForm data={data} account={account} actionsTarget={footer} onDone={() => onOpenChange(false)} onDelete={() => setConfirm(true)} />}
          </DialogPanel>
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
      {account && (
        <DeleteAccountDialog
          open={confirm}
          onOpenChange={setConfirm}
          data={data}
          account={account}
          onDone={() => {
            setConfirm(false);
            onOpenChange(false);
          }}
        />
      )}
    </>
  );
}

function AccountForm({
  data,
  account,
  actionsTarget,
  onDone,
  onDelete,
}: {
  data: MockData;
  account?: Account;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const balance = account ? accountBalance(data, account) : 0;
  const start = useMemo(
    () => ({
      name: account?.name ?? "",
      type: account?.type ?? ("bank" as AccountType),
      currency: account?.currency ?? ("UAH" as Currency),
      balance: account ? String(balance) : "",
      saving: !!account?.saving,
      isDefault: account ? !!account.isDefault : data.accounts.length === 0,
    }),
    // balance is derived from account + data
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [account, data.accounts.length],
  );
  const [v, setV] = useState(start);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const used = account ? accountUsage(data, account.id) : { transactions: 0, transfers: 0 };
  /** Has history: a new currency converts it (prod: Dev Panel "Convert Account Currency", Settings decision 01.12). */
  const converting = !!account && used.transactions + used.transfers > 0 && v.currency !== account.currency;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const amount = v.balance.trim() ? parseAmount(v.balance) : 0;
  const valid = v.name.trim().length > 0 && Number.isFinite(amount);
  const dirty = JSON.stringify(v) !== JSON.stringify(start);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const fields = { name: v.name.trim(), type: v.type, currency: v.currency, saving: v.saving, isDefault: v.isDefault };
    if (account && converting) {
      mockActions.convertAccount(account.id, v.currency);
      const base = round2(convert(account.initialBalance, account.currency, v.currency));
      const was = round2(convert(balance, account.currency, v.currency));
      mockActions.updateAccount(account.id, { ...fields, initialBalance: base + (amount - was) });
      toastManager.add({ title: `Converted to ${v.currency}`, type: "success" });
    } else if (account) {
      mockActions.updateAccount(account.id, { ...fields, initialBalance: account.initialBalance + (amount - balance) });
      toastManager.add({ title: "Changes saved", type: "success" });
    } else {
      mockActions.addAccount({ ...fields, initialBalance: amount, color: COLORS[data.accounts.length % COLORS.length] });
      toastManager.add({ title: "Account added", type: "success" });
    }
    onDone();
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input autoComplete="off" placeholder="e.g. Monobank" value={v.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!account} />
      </Field>

      <div>
        <FormLabel>Type</FormLabel>
        <div role="radiogroup" aria-label="Type" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {TYPES.map((t) => {
            const on = v.type === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ type: t })}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  on ? "border-primary/60 bg-primary/10" : "border-surface-border bg-surface hover:bg-surface-hover",
                )}
              >
                <IconTile icon={ACCOUNT_TYPE_ICON[t]} color={on ? "var(--primary)" : "var(--muted-foreground)"} size="sm" />
                <span className="w-full truncate font-medium text-xs">{ACCOUNT_TYPE_LABEL[t]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <FormLabel>Currency</FormLabel>
        <SegmentedControl className="w-full">
          {CURRENCIES.map((c) => (
            <SegmentedControlItem
              key={c}
              className="flex-1"
              data-checked={v.currency === c ? "" : undefined}
              aria-pressed={v.currency === c}
              onClick={() => {
                if (c === v.currency) return;
                // Keep the balance field meaningful: show it in the new currency.
                const n = v.balance.trim() ? parseAmount(v.balance) : 0;
                set({ currency: c, balance: Number.isFinite(n) && account ? String(round2(convert(n, v.currency, c))) : v.balance });
              }}
            >
              {c}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        {converting && account && (
          <p className="mt-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            {plural(used.transactions + used.transfers, "transaction")} will be converted from {account.currency} to {v.currency} at today&apos;s rate ({rateLabel(account.currency, v.currency)}). This can&apos;t be undone.
          </p>
        )}
      </div>

      <div>
        <FormLabel>{account ? "Current balance" : "Balance now"}</FormLabel>
        <AmountInput value={v.balance} onChange={(balance) => set({ balance })} currency={v.currency} label="" signed />
        <p className="mt-1.5 text-muted-foreground text-xs">{account ? "Changing it adjusts the starting balance. Transactions stay as they are." : "Start with a minus for a card in debt."}</p>
      </div>

      <div className="divide-y divide-divider rounded-xl border border-surface-border bg-surface">
        <SwitchRow
          label="Savings"
          hint="Not counted in your available balance."
          checked={v.saving}
          onChange={(saving) => set({ saving })}
        />
        <SwitchRow
          label="Default account"
          hint="Picked first when you add a transaction."
          checked={v.isDefault}
          onChange={(isDefault) => set({ isDefault })}
        />
      </div>

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={account ? (converting ? `Convert to ${v.currency}` : "Save") : "Add account"}
        disabled={!valid || (!!account && !dirty)}
        leading={
          account && (
            <Button type="button" variant="destructive-outline" size="icon-xl" aria-label="Delete or archive account" onClick={onDelete}>
              <Trash2 />
            </Button>
          )
        }
      />
    </form>
  );
}

function SwitchRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 px-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-sm">{label}</span>
        <span className="block text-muted-foreground text-xs">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

/** Rate written from the stronger currency: "1 USD = 41.5 UAH", not "1 UAH = 0.02 USD". */
function rateLabel(a: Currency, b: Currency) {
  const [hi, lo] = convert(1, a, b) >= 1 ? [a, b] : [b, a];
  return `1 ${hi} = ${Math.round(convert(1, hi, lo) * 100) / 100} ${lo}`;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Delete with history (A1 decision 01.12). Prod deleted only the account and left its transactions
 * without an account. Here: no history → plain confirm. With history → Archive (keeps everything,
 * hides the account) or delete everything after typing the name.
 */
export function DeleteAccountDialog({
  open,
  onOpenChange,
  data,
  account,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: MockData;
  account: Account;
  onDone: () => void;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const used = accountUsage(data, account.id);
  const items = used.transactions + used.transfers;
  const what = [used.transactions && plural(used.transactions, "transaction"), used.transfers && plural(used.transfers, "transfer")].filter(Boolean).join(" and ");

  const remove = () => {
    mockActions.deleteAccount(account.id);
    toastManager.add({ title: `${account.name} deleted`, type: "success" });
    onDone();
    router.push("/accounts");
  };
  const archive = () => {
    mockActions.updateAccount(account.id, { archived: true, isDefault: false });
    toastManager.add({ title: `${account.name} archived`, description: "Its history stays in Transactions.", type: "success" });
    onDone();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setTyped("");
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {account.name}?</AlertDialogTitle>
          <AlertDialogDescription>{items === 0 ? "It has no transactions. This can't be undone." : `It has ${what}.`}</AlertDialogDescription>
        </AlertDialogHeader>
        {items > 0 && (
          <div className="flex flex-col gap-3 px-6 pb-6">
            <div className="rounded-xl border border-surface-border bg-surface p-3">
              <p className="flex items-center gap-2 font-medium text-sm">
                <Archive className="size-4 text-muted-foreground" />
                Archive instead
              </p>
              <p className="mt-1 text-muted-foreground text-xs">Hidden from accounts, pickers and balances. Its history stays in Transactions and Analytics. You can restore it.</p>
              <Button className="mt-3 w-full" variant="outline" onClick={archive}>
                Archive account
              </Button>
            </div>
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <p className="flex items-center gap-2 font-medium text-destructive-foreground text-sm">
                <Trash2 className="size-4" />
                Delete with all history
              </p>
              <p className="mt-1 text-muted-foreground text-xs">
                Removes the account and its {what}.{used.transfers > 0 && " Balances of the other accounts in those transfers change."} Can&apos;t be undone.
              </p>
              <Input className="mt-3" autoComplete="off" placeholder={`Type ${account.name} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Account name" />
              <Button className="mt-2 w-full" variant="destructive" disabled={typed.trim() !== account.name} onClick={remove}>
                Delete account and {plural(items, "item")}
              </Button>
            </div>
          </div>
        )}
        {items === 0 ? (
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button variant="destructive" onClick={remove}>
              Delete
            </Button>
          </AlertDialogFooter>
        ) : (
          <AlertDialogFooter variant="bare" className="-mt-3">
            <AlertDialogClose render={<Button variant="ghost" className="w-full" />}>Cancel</AlertDialogClose>
          </AlertDialogFooter>
        )}
      </AlertDialogPopup>
    </AlertDialog>
  );
}

/** Strip on an archived account's page: what it means and the way back. */
export function ArchivedNote({ account }: { account: Account }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-surface-border bg-muted p-3 dark:bg-black/25">
      <Archive className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 text-muted-foreground text-sm">Archived. Not counted in balances and hidden from pickers.</p>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          mockActions.updateAccount(account.id, { archived: false });
          toastManager.add({ title: `${account.name} restored`, type: "success" });
        }}
      >
        <ArchiveRestore />
        Restore
      </Button>
    </div>
  );
}
