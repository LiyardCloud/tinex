"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, ChevronDown, Trash2 } from "lucide-react";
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
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { toastManager } from "@/components/ui/toast";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { AmountInput, OptionCards, parseAmount } from "@/components/tinex/pickers";
import { type Account, type AccountType, type Currency, CURRENCIES } from "@/core/models";
import { useConvertAccount, useCreateAccount, useDeleteAccount, useSetDefaultAccount, useUpdateAccount } from "@/hooks/data";
import { ACCOUNT_TYPE_ICON, ACCOUNT_TYPE_LABEL } from "@/lib/icons";
import { accountBalance, accountConversion, accountUsage, conv, type FinanceData, round2 } from "@/modules/finance";

const TYPES: AccountType[] = ["bank", "cash", "credit_card", "investment", "other"];
/** The three the prototype shows as a switch; the rest sit behind «More». */
const MAIN_CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];
const COLORS = ["#6366f1", "#10b981", "#0ea5e9", "#a855f7", "#ec4899", "#64748b"];

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const errorToast = (title: string, retry: () => void) =>
  toastManager.add({ type: "error", title, description: "Check your connection and try again.", actionProps: { children: "Retry", onClick: retry } });

/**
 * Add and Edit account — one form (A1). Replaces prod's Add modal, the «Account settings» card, the type sheet
 * and «Mark saving». Type and the Savings switch are separate: type is what the account is, Savings is whether
 * its money counts as available. The amount is the current balance; on Edit it adjusts the stored balance so
 * the history stays as it is.
 */
export function AccountDialog({
  open,
  onOpenChange,
  data,
  account,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: FinanceData;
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
  data: FinanceData;
  account?: Account;
  actionsTarget: HTMLElement | null;
  onDone: () => void;
  onDelete: () => void;
}) {
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const convert = useConvertAccount();
  const setDefault = useSetDefaultAccount();
  const busy = [create, update, convert, setDefault].some((m) => m.isPending);

  // The form starts once per open (the dialog mounts it only while open).
  const [start] = useState(() => {
    const now = account ? accountBalance(data, account) : 0;
    return {
      now,
      v: {
        name: account?.name ?? "",
        type: account?.type ?? ("bank" as AccountType),
        currency: account?.currency ?? ("UAH" as Currency),
        balance: account ? String(now) : "",
        saving: !!account?.isSaving,
        isDefault: account ? !!account.isDefault : data.accounts.length === 0,
      },
    };
  });
  const [v, setV] = useState(start.v);
  const set = (patch: Partial<typeof v>) => setV((s) => ({ ...s, ...patch }));
  const formId = useId();
  const created = useRef<string | null>(null);
  const used = account ? accountUsage(data, account.id) : { transactions: 0, transfers: 0 };
  const items = used.transactions + used.transfers;
  /** Has history: a new currency converts it (ST1). Without history the currency simply changes. */
  const converting = !!account && items > 0 && v.currency !== account.currency;
  const amount = v.balance.trim() ? parseAmount(v.balance) : 0;
  const valid = v.name.trim().length > 0 && Number.isFinite(amount);
  const dirty = JSON.stringify(v) !== JSON.stringify(start.v);
  // An older account type the picker no longer offers stays selectable for that account.
  const types = account && !TYPES.includes(account.type) ? [...TYPES, account.type] : TYPES;

  const pickCurrency = (c: Currency) => {
    if (c === v.currency) return;
    // Keep the balance field meaningful: on Edit show it in the new currency.
    const n = v.balance.trim() ? parseAmount(v.balance) : 0;
    set({ currency: c, balance: account && Number.isFinite(n) ? String(round2(conv(data, n, v.currency, c))) : v.balance });
  };

  const save = async () => {
    const fields = { name: v.name.trim(), type: v.type, isSaving: v.saving };
    if (!account) {
      // A retry after a failed «make default» must not add the account a second time.
      const id =
        created.current ??
        (await create.mutateAsync({
          ...fields,
          currency: v.currency,
          balance: amount,
          color: COLORS[data.accounts.length % COLORS.length],
          isDefault: v.isDefault,
        }));
      created.current = id;
      if (v.isDefault && data.accounts.length > 0) await setDefault.mutateAsync(id);
      return "Account added";
    }
    const becameDefault = v.isDefault && !account.isDefault;
    const defaultField = !v.isDefault && account.isDefault ? { isDefault: false } : {};
    if (v.currency !== account.currency) {
      // Any currency change restates the stored balance and the scheduled payments; with history it also
      // converts the transactions (the warning above names them).
      const plan = accountConversion(data, account, v.currency);
      // The converted balance, moved by whatever the person typed on top of it.
      plan.balance = round2(plan.balance + (amount - round2(conv(data, start.now, account.currency, v.currency))));
      await convert.mutateAsync({ plan, fields: { ...fields, ...defaultField } });
    } else {
      await update.mutateAsync({ id: account.id, ...fields, ...defaultField, balance: round2(account.balance + (amount - start.now)) });
    }
    if (becameDefault) await setDefault.mutateAsync(account.id);
    return converting ? `Converted to ${v.currency}` : "Changes saved";
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!valid || busy) return;
    save()
      .then((title) => {
        toastManager.add({ type: "success", title });
        onDone();
      })
      .catch((err) => {
        console.error("Failed to save the account", err);
        errorToast(account ? "Couldn't save the account" : "Couldn't add the account", () => submit());
      });
  };

  const others = CURRENCIES.map((c) => c.value).filter((c) => !MAIN_CURRENCIES.includes(c));
  const other = !MAIN_CURRENCIES.includes(v.currency);

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input autoComplete="off" placeholder="e.g. Monobank" value={v.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!account} />
      </Field>

      <div>
        <FormLabel>Type</FormLabel>
        <OptionCards label="Type" value={v.type} onChange={(type) => set({ type })} options={types.map((t) => ({ id: t, label: ACCOUNT_TYPE_LABEL[t], icon: ACCOUNT_TYPE_ICON[t] }))} />
      </div>

      <div>
        <FormLabel>Currency</FormLabel>
        <SegmentedControl className="w-full">
          {MAIN_CURRENCIES.map((c) => (
            <SegmentedControlItem key={c} className="flex-1" data-checked={v.currency === c ? "" : undefined} aria-pressed={v.currency === c} onClick={() => pickCurrency(c)}>
              {c}
            </SegmentedControlItem>
          ))}
          <Menu>
            <MenuTrigger
              render={<SegmentedControlItem className="flex-1" data-checked={other ? "" : undefined} aria-pressed={other} />}
              aria-label="Other currency"
            >
              {other ? v.currency : "More"}
              <ChevronDown className="size-3.5 opacity-60" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuRadioGroup value={v.currency} onValueChange={(c) => pickCurrency(c as Currency)}>
                {others.map((c) => (
                  <MenuRadioItem key={c} value={c}>
                    {c}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
        </SegmentedControl>
        {converting && (
          <p className="mt-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            {plural(items, "transaction")} will be converted from {account.currency} to {v.currency} at today&apos;s rate ({rateLabel(data, account.currency, v.currency)}). This can&apos;t be undone.
          </p>
        )}
      </div>

      <div>
        <FormLabel>{account ? "Current balance" : "Balance now"}</FormLabel>
        <AmountInput value={v.balance} onChange={(balance) => set({ balance })} currency={v.currency} label="" signed />
        <p className="mt-1.5 text-muted-foreground text-xs">
          {account ? "Changing it adjusts the starting balance. Transactions stay as they are." : "Start with a minus for a card in debt."}
        </p>
      </div>

      <div className="divide-y divide-divider rounded-xl border border-surface-border bg-surface">
        <SwitchRow label="Savings" hint="Not counted in your available balance." checked={v.saving} onChange={(saving) => set({ saving })} />
        <SwitchRow label="Default account" hint="Picked first when you add a transaction." checked={v.isDefault} onChange={(isDefault) => set({ isDefault })} />
      </div>

      <FormActions
        formId={formId}
        target={actionsTarget}
        submitLabel={account ? (converting ? `Convert to ${v.currency}` : "Save") : "Add account"}
        disabled={!valid || busy || (!!account && !dirty)}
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
    <Field className="flex-row items-center gap-3 px-3 py-3">
      <FieldLabel className="min-w-0 flex-1 cursor-pointer flex-col items-start gap-0">
        <span className="block font-medium text-sm">{label}</span>
        <span className="block font-normal text-muted-foreground text-xs">{hint}</span>
      </FieldLabel>
      <Switch checked={checked} onCheckedChange={onChange} />
    </Field>
  );
}

/** Rate written from the stronger currency: «1 USD = 41.5 UAH», not «1 UAH = 0.02 USD». */
function rateLabel(data: FinanceData, a: Currency, b: Currency) {
  const [hi, lo] = conv(data, 1, a, b) >= 1 ? [a, b] : [b, a];
  return `1 ${hi} = ${round2(conv(data, 1, hi, lo))} ${lo}`;
}

/**
 * Delete with history (A1). Prod deleted only the account document and left its transactions orphaned.
 * No history → a plain confirm. With history → Archive (keeps everything, hides the account) or delete
 * everything after typing the name.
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
  data: FinanceData;
  account: Account;
  onDone: () => void;
}) {
  const router = useRouter();
  const del = useDeleteAccount();
  const update = useUpdateAccount();
  const [typed, setTyped] = useState("");
  const used = accountUsage(data, account.id);
  const items = used.transactions + used.transfers;
  const what = [used.transactions && plural(used.transactions, "transaction"), used.transfers && plural(used.transfers, "transfer")].filter(Boolean).join(" and ");
  const busy = del.isPending || update.isPending;

  const remove = () =>
    del
      .mutateAsync(account.id)
      .then(() => {
        toastManager.add({ type: "success", title: `${account.name} deleted` });
        onDone();
        router.push("/accounts");
      })
      .catch((err) => {
        console.error("Failed to delete the account", err);
        errorToast("Couldn't delete the account", remove);
      });
  const archive = () =>
    update
      .mutateAsync({ id: account.id, archived: true, isDefault: false })
      .then(() => {
        toastManager.add({ type: "success", title: `${account.name} archived`, description: "Its history stays in Transactions." });
        onDone();
      })
      .catch((err) => {
        console.error("Failed to archive the account", err);
        errorToast("Couldn't archive the account", archive);
      });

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
            {!account.archived && (
              <div className="rounded-xl border border-surface-border bg-surface p-3">
                <p className="flex items-center gap-2 font-medium text-sm">
                  <Archive className="size-4 text-muted-foreground" />
                  Archive instead
                </p>
                <p className="mt-1 text-muted-foreground text-xs">Hidden from accounts, pickers and balances. Its history stays in Transactions and Analytics. You can restore it.</p>
                <Button className="mt-3 w-full" variant="outline" onClick={archive} disabled={busy}>
                  Archive account
                </Button>
              </div>
            )}
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <p className="flex items-center gap-2 font-medium text-destructive-foreground text-sm">
                <Trash2 className="size-4" />
                Delete with all history
              </p>
              <p className="mt-1 text-muted-foreground text-xs">
                Removes the account and its {what}.{used.transfers > 0 && " Balances of the other accounts in those transfers change."} Can&apos;t be undone.
              </p>
              <Input className="mt-3" autoComplete="off" placeholder={`Type ${account.name} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Account name" />
              <Button className="mt-2 w-full" variant="destructive" disabled={typed.trim() !== account.name || busy} onClick={remove}>
                Delete account and {plural(items, "item")}
              </Button>
            </div>
          </div>
        )}
        {items === 0 ? (
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button variant="destructive" onClick={remove} disabled={busy}>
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
  const update = useUpdateAccount();
  const restore = () =>
    update
      .mutateAsync({ id: account.id, archived: false })
      .then(() => toastManager.add({ type: "success", title: `${account.name} restored` }))
      .catch((err) => {
        console.error("Failed to restore the account", err);
        errorToast("Couldn't restore the account", restore);
      });
  return (
    <div className="flex items-center gap-3 rounded-xl border border-surface-border bg-muted p-3 dark:bg-black/25">
      <Archive className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 text-muted-foreground text-sm">Archived. Not counted in balances and hidden from pickers.</p>
      <Button size="sm" variant="outline" onClick={restore} disabled={update.isPending}>
        <ArchiveRestore />
        Restore
      </Button>
    </div>
  );
}
