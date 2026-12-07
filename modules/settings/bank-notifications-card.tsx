"use client";

import { BellRing, Copy, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { errorToast } from "@/components/tinex/error-toast";
import { Money } from "@/components/tinex/money";
import { LoadError } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toastManager } from "@/components/ui/toast";
import type { Account } from "@/core/models";
import { type BankRule, type PendingBankNotification, useAccountsQuery, useBankRulesQuery, useDeleteBankRule, usePendingBankNotificationsQuery, useSetBankRule, useTransactionsQuery } from "@/hooks/data";
import { API_URL } from "@/hooks/data/tinex-api";
import { shortDate } from "@/lib/date-format";
import { useFormat } from "@/lib/prefs";
import { plural } from "@/lib/utils";
import { byAccountUse } from "@/modules/finance";
import { SettingsRow } from "./settings-cards";

/** Where the iPhone Shortcut posts the notifications (TNX-131). */
export const BANK_NOTIFICATIONS_URL = `${API_URL}/v1/bank-notifications`;
/** Anchor of the card: Needs attention on Home links here. */
export const BANK_CARD_ID = "bank-notifications";

/** «Privat24 · card 4*27», «monobank». */
export const ruleLabel = (r: Pick<BankRule, "sourceName" | "card">) => (r.card ? `${r.sourceName} · card ${r.card}` : r.sourceName);

function AccountSelect({ accounts, value, onChange, label, disabled }: { accounts: Account[]; value: string | null; onChange: (id: string) => void; label: string; disabled?: boolean }) {
  const items = accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` }));
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as string)} disabled={disabled}>
      <SelectTrigger className="w-44" aria-label={label}>
        <SelectValue placeholder="Choose account" />
      </SelectTrigger>
      <SelectPopup>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

function ShortcutAddress() {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(BANK_NOTIFICATIONS_URL);
      toastManager.add({ type: "success", title: "Address copied" });
    } catch {
      errorToast("Couldn't copy: select the address and copy it");
    }
  };
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <p className="text-muted-foreground text-xs">
        In Shortcuts, add a Notification automation for the bank apps that sends each notification here with a Read &amp; write API token.
      </p>
      <div className="flex items-center gap-2">
        <Input readOnly value={BANK_NOTIFICATIONS_URL} aria-label="Address for the Shortcut" className="font-mono" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="outline" size="icon" aria-label="Copy the Shortcut address" onClick={() => void copy()}>
          <Copy />
        </Button>
      </div>
      <Button variant="link" size="sm" className="self-start px-0" render={<a href={`${API_URL}/docs`} target="_blank" rel="noreferrer" />}>
        How to set up the Shortcut
      </Button>
    </div>
  );
}

/** A notification waiting for its account: what it says, and the account to put it (and the next ones of its card) on. */
function PendingRow({ n, accounts }: { n: PendingBankNotification; accounts: Account[] }) {
  const set = useSetBankRule();
  const f = useFormat();
  const [accountId, setAccountId] = useState<string | null>(null);
  const label = ruleLabel({ sourceName: n.sourceName, card: n.parsed.card });
  const add = () => {
    if (!accountId) return;
    set.mutate(
      { notificationId: n.id, accountId },
      {
        onSuccess: (r) => toastManager.add({ type: "success", title: r.added > 1 ? `${plural(r.added, "transaction")} added` : "Transaction added", description: `${label} now goes to ${accounts.find((a) => a.id === accountId)?.name ?? "this account"}` }),
        onError: (error) => {
          console.error("Failed to pick the account of a bank notification", error);
          errorToast("Couldn't add the transaction", add);
        },
      },
    );
  };
  return (
    <div className="flex flex-col gap-2 px-4 py-3" data-bank-pending="">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-sm">{n.parsed.description || n.sourceName}</p>
          <p className="text-muted-foreground text-xs">
            {label} · {shortDate(n.parsed.date)} {f.time(n.parsed.date.toISOString())}
          </p>
        </div>
        <Money amount={n.parsed.type === "expense" ? -n.parsed.amount : n.parsed.amount} currency={n.parsed.currency} sign="always" tone="auto" className="shrink-0 font-semibold text-sm" />
      </div>
      {n.reason === "no_category" ? (
        <p className="text-muted-foreground text-xs">Add an {n.parsed.type} category first, then pick the account again.</p>
      ) : null}
      <div className="flex items-center gap-2">
        <AccountSelect accounts={accounts} value={accountId} onChange={setAccountId} label={`Account for ${label}`} disabled={set.isPending} />
        <Button size="sm" disabled={!accountId || set.isPending} loading={set.isPending} onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}

function RuleRow({ rule, accounts, all }: { rule: BankRule; accounts: Account[]; all: Account[] }) {
  const set = useSetBankRule();
  const del = useDeleteBankRule();
  const askConfirm = useConfirm();
  const label = ruleLabel(rule);
  const account = accounts.find((a) => a.id === rule.accountId);
  const archived = !account && all.some((a) => a.id === rule.accountId);
  const move = (accountId: string) =>
    set.mutate(
      { ruleId: rule.id, accountId },
      {
        onSuccess: () => toastManager.add({ type: "success", title: "Rule saved", description: `${label} → ${accounts.find((a) => a.id === accountId)?.name ?? ""}` }),
        onError: (error) => {
          console.error("Failed to change a bank rule", error);
          errorToast("Couldn't save the rule", () => move(accountId));
        },
      },
    );
  const remove = async () => {
    const ok = await askConfirm({
      title: `Stop adding ${label}?`,
      description: "New notifications of it will wait until you pick an account. Transactions added before stay.",
      confirmLabel: "Delete rule",
      destructive: true,
    });
    if (!ok) return;
    del.mutate(rule.id, {
      onSuccess: () => toastManager.add({ type: "success", title: "Rule deleted", description: label }),
      onError: (error) => {
        console.error("Failed to delete a bank rule", error);
        errorToast("Couldn't delete the rule", () => void remove());
      },
    });
  };
  return (
    <SettingsRow title={label} hint={account ? `Goes to ${account.name}` : archived ? "The account is archived: new notifications wait" : "The account is gone: new notifications wait"}>
      <AccountSelect accounts={accounts} value={account ? rule.accountId : null} onChange={move} label={`Account for ${label}`} disabled={set.isPending || del.isPending} />
      <Button size="icon" variant="ghost" aria-label={`Delete the rule for ${label}`} disabled={del.isPending} onClick={() => void remove()}>
        <Trash2 />
      </Button>
    </SettingsRow>
  );
}

/**
 * Bank notifications (TNX-132): the Shortcut address, notifications waiting for an account (picking one saves the
 * rule of that card and adds every waiting one), and the rules «source + card → account».
 */
export function BankNotificationsCard() {
  const pending = usePendingBankNotificationsQuery();
  const rules = useBankRulesQuery();
  const accounts = useAccountsQuery();
  const transactions = useTransactionsQuery();
  // Most used first, like every account list (TNX-135).
  const active = useMemo(() => byAccountUse((accounts.data ?? []).filter((a) => !a.archived), transactions.data ?? []), [accounts.data, transactions.data]);
  const loading = pending.isPending || rules.isPending || accounts.isPending;
  const failed = pending.isError || rules.isError;

  return (
    <div id={BANK_CARD_ID} className="scroll-mt-20">
      <WidgetCard title="Bank notifications" list>
        <SettingsRow icon={BellRing} tone="var(--primary)" title="Add transactions from notifications" hint="Privat24, monobank and Bybit Card payments on your iPhone become transactions, marked with a bell." />
        <ShortcutAddress />
        {loading ? (
          <div className="px-4 py-3">
            <Skeleton className="h-9 w-full" />
          </div>
        ) : failed ? (
          <LoadError
            onRetry={() => {
              void pending.refetch();
              void rules.refetch();
            }}
          />
        ) : (
          <>
            {pending.data!.length > 0 && (
              <>
                <p className="px-4 pt-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Waiting for an account · {pending.data!.length}</p>
                {pending.data!.map((n) => (
                  <PendingRow key={n.id} n={n} accounts={active} />
                ))}
              </>
            )}
            <p className="px-4 pt-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Rules</p>
            {rules.data!.length === 0 ? (
              <p className="px-4 py-3 text-muted-foreground text-xs">No rules yet. The first notification of each card waits here until you pick its account.</p>
            ) : (
              rules.data!.map((r) => <RuleRow key={r.id} rule={r} accounts={active} all={accounts.data ?? []} />)
            )}
          </>
        )}
      </WidgetCard>
    </div>
  );
}
