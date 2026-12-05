"use client";

import { useRef, useState } from "react";
import { CircleAlert, Download, Trash2, TriangleAlert, Upload } from "lucide-react";
import { useIsMutating } from "@tanstack/react-query";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toastManager } from "@/components/ui/toast";
import { useAccountsQuery, useDeleteAllData, useDeleteAllTransactions, useRestoreBackup, useTransactionsQuery } from "@/hooks/data";
import { isV2Preview, V2_PREVIEW_NOTE } from "@/lib/channel";
import { backupDate, countsLabel, plural, readBackup, transactionCount } from "./backup";
import { SettingsRow } from "./settings-cards";
import { useExportBackup } from "./use-backup";

const BULK = new Set(["deleteAllTransactions", "deleteAllData", "restoreBackup"]);
/** True while any whole-account write (restore, delete all) runs: the other buttons wait. */
const useBulkBusy = () => useIsMutating({ predicate: (m) => BULK.has(String(m.options.mutationKey?.[0])) }) > 0;

/** What the person has now, for the hints and confirmations. */
function useCurrent() {
  const accounts = useAccountsQuery().data ?? [];
  const transactions = useTransactionsQuery().data ?? [];
  return { accounts, transactions };
}

const errorToast = (title: string) => toastManager.add({ type: "error", title, description: "Check your connection and try again." });

/** Data: Export backup and Restore from backup (checked, then confirmed with the backup's date and counts). */
export function DataCard() {
  const current = useCurrent();
  const { exportBackup, exporting } = useExportBackup();
  const restore = useRestoreBackup();
  const askConfirm = useConfirm();
  const busy = useBulkBusy();
  const locked = isV2Preview();
  const input = useRef<HTMLInputElement>(null);
  const [notBackup, setNotBackup] = useState(false);

  const onFile = async (file: File) => {
    const backup = readBackup(await file.text());
    setNotBackup(!backup);
    if (!backup) return;
    const ok = await askConfirm({
      title: "Replace your data with this backup?",
      description: `Backup from ${backupDate(backup.exportedAt)}: ${countsLabel(backup.data)}. What you have now (${countsLabel(current)}) will be replaced. This can't be undone.`,
      confirmLabel: "Replace",
      destructive: true,
      secondaryAction: { label: "Export current first", onClick: () => void exportBackup() },
    });
    if (!ok) return;
    restore.mutate(backup, {
      onSuccess: () => toastManager.add({ type: "success", title: "Backup restored", description: countsLabel(backup.data) }),
      onError: (error) => {
        console.error("Failed to restore the backup", error);
        errorToast("Couldn't restore the backup");
      },
    });
  };

  return (
    <WidgetCard title="Data" list>
      <SettingsRow icon={Download} tone="var(--primary)" title="Export backup" hint={`One JSON file with everything: ${countsLabel(current)}.`}>
        <Button size="sm" variant="outline" onClick={() => void exportBackup()} disabled={exporting} loading={exporting}>
          Export
        </Button>
      </SettingsRow>
      <SettingsRow icon={Upload} title="Restore from backup" hint={locked ? V2_PREVIEW_NOTE : "Replaces all your data with a Tinex backup file."}>
        <Button
          size="sm"
          variant="outline"
          aria-label="Restore from backup"
          onClick={() => input.current?.click()}
          disabled={locked || busy}
          loading={restore.isPending}
        >
          Restore…
        </Button>
        <Input
          ref={input}
          unstyled
          nativeInput
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Backup file"
          disabled={locked || busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void onFile(f);
          }}
        />
      </SettingsRow>
      {notBackup && (
        <div className="px-4 py-3">
          <Alert variant="error">
            <CircleAlert />
            <AlertTitle>Not a Tinex backup</AlertTitle>
            <AlertDescription>Choose a file made with Export backup.</AlertDescription>
          </Alert>
        </div>
      )}
    </WidgetCard>
  );
}

const PHRASE = "delete";

/** Danger zone: Delete all transactions (confirm) and Delete all data (type «delete»), each with «Export backup first». */
export function DangerZoneCard() {
  const current = useCurrent();
  const { exportBackup } = useExportBackup();
  const deleteTx = useDeleteAllTransactions();
  const deleteAll = useDeleteAllData();
  const askConfirm = useConfirm();
  const busy = useBulkBusy();
  const locked = isV2Preview();
  const tx = transactionCount(current.transactions);
  const exportFirst = { label: "Export backup first", onClick: () => void exportBackup() };

  const onDeleteTransactions = async () => {
    const ok = await askConfirm({
      title: `Delete ${plural(tx, "transaction")}?`,
      description: "Transactions, transfers and import history will be deleted. Account balances go back to their starting balance. This can't be undone.",
      confirmLabel: "Delete transactions",
      destructive: true,
      secondaryAction: exportFirst,
    });
    if (!ok) return;
    deleteTx.mutate(undefined, {
      onSuccess: (n) => toastManager.add({ type: "success", title: `${plural(n, "transaction")} deleted` }),
      onError: (error) => {
        console.error("Failed to delete all transactions", error);
        errorToast("Couldn't delete the transactions");
      },
    });
  };

  const onDeleteAll = async () => {
    const ok = await askConfirm({
      title: "Delete all data?",
      description: `${countsLabel(current)}, budgets, scheduled payments, wishlists and import history will be deleted. Categories go back to the defaults. This can't be undone.`,
      confirmLabel: "Delete everything",
      destructive: true,
      typeToConfirm: PHRASE,
      secondaryAction: exportFirst,
    });
    if (!ok) return;
    deleteAll.mutate(undefined, {
      onSuccess: () => toastManager.add({ type: "success", title: "All data deleted" }),
      onError: (error) => {
        console.error("Failed to delete all data", error);
        errorToast("Couldn't delete all data");
      },
    });
  };

  return (
    <WidgetCard title="Danger zone" list>
      {locked && <p className="px-4 py-2.5 text-muted-foreground text-xs">{V2_PREVIEW_NOTE}</p>}
      <SettingsRow
        icon={Trash2}
        tone="var(--destructive)"
        title="Delete all transactions"
        hint={tx ? `${plural(tx, "transaction")} and transfers. Accounts, categories and budgets stay.` : "Nothing to delete."}
      >
        <Button
          size="sm"
          variant="destructive-outline"
          aria-label="Delete all transactions"
          disabled={locked || busy || !tx}
          loading={deleteTx.isPending}
          onClick={() => void onDeleteTransactions()}
        >
          Delete
        </Button>
      </SettingsRow>
      <SettingsRow icon={TriangleAlert} tone="var(--destructive)" title="Delete all data" hint="Everything goes; you start like a new user.">
        <Button
          size="sm"
          variant="destructive-outline"
          aria-label="Delete all data"
          disabled={locked || busy}
          loading={deleteAll.isPending}
          onClick={() => void onDeleteAll()}
        >
          Delete
        </Button>
      </SettingsRow>
    </WidgetCard>
  );
}
