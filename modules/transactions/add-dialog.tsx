"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { BellRing, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { toastManager } from "@/components/ui/toast";
import { errorToast } from "@/components/tinex/error-toast";
import { ScreenSkeleton } from "@/components/tinex/states";
import {
  useCreateTransaction,
  useCreateTransfer,
  useDeleteTransaction,
  useDeleteTransfer,
  useFinanceData,
  useRestoreTransactions,
  useUpdateTransaction,
  useUpdateTransfer,
} from "@/hooks/data";
import { cn } from "@/lib/utils";
import { activeAccounts, type FinanceData, type FinanceTx, type TransferView, usdRate } from "@/modules/finance";
import { type EditTarget, findEditTarget, recreateInput, transferCategoryIds } from "./form-logic";
import { TransactionForm, type TxKind, type TxPayload } from "./transaction-form";
import { type TransferPayload, TransferForm } from "./transfer-form";

type Tab = TxKind | "transfer";
const TABS: { id: Tab; label: string; title: string }[] = [
  { id: "expense", label: "Expense", title: "New expense" },
  { id: "income", label: "Income", title: "New income" },
  { id: "transfer", label: "Transfer", title: "New transfer" },
];

export interface AddDialogOptions {
  mode?: "transaction" | "transfer";
  /** Account the new entry starts on (account page). */
  accountId?: string;
  /** Edit this transaction, or the transfer this leg (or pair id) belongs to — same dialog as Add (T1). */
  editId?: string;
}

const Ctx = createContext<{ open: (o?: AddDialogOptions) => void } | null>(null);

/** Opens the add / edit dialog from anywhere (bottom bar «+», sidebar Add, the N key, rows, Home). */
export function useAddDialog() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useAddDialog needs <AddDialogProvider>");
  return value;
}

/**
 * Add / Edit expense, income or transfer in one dialog: a bottom sheet on phones, a wide two-column dialog on
 * desktop (TNX-77). One switch for the three types is the first row of the left column (I4). Edit opens the same
 * form with the same fields; a transfer is edited as its pair. Delete sits next to Save and offers Undo (G1).
 */
export function AddDialogProvider({ children }: { children: React.ReactNode }) {
  const { data } = useFinanceData();
  const [state, setState] = useState<{ open: boolean; tab: Tab; accountId?: string; editId?: string; key: number }>({ open: false, tab: "expense", key: 0 });
  const open = useCallback((o?: AddDialogOptions) => {
    setState((s) => ({ open: true, tab: o?.mode === "transfer" ? "transfer" : "expense", accountId: o?.accountId, editId: o?.editId, key: s.key + 1 }));
  }, []);
  const close = () => setState((s) => ({ ...s, open: false }));
  const value = useMemo(() => ({ open }), [open]);
  // The form portals its buttons here: they stay put while the form scrolls.
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);

  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog open={state.open} onOpenChange={(o) => !o && close()}>
        <DialogPopup className="sm:max-w-xl md:max-w-4xl [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogBody
            key={state.key}
            data={data}
            tab={state.tab}
            setTab={(t) => setState((s) => ({ ...s, tab: t }))}
            accountId={state.accountId}
            editId={state.editId}
            footer={footer}
            onDone={close}
          />
          {/* 24px above the button (20 + the panel's bottom inset), same as its side and bottom inset (I4). */}
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
    </Ctx.Provider>
  );
}

function DialogBody({
  data,
  tab: tabProp,
  setTab,
  accountId,
  editId,
  footer,
  onDone,
}: {
  data: FinanceData | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  accountId?: string;
  editId?: string;
  footer: HTMLDivElement | null;
  onDone: () => void;
}) {
  // Resolved once the data is there and then kept: a save or delete must not swap the form under the cursor.
  const live = data && editId ? findEditTarget(data, editId) : null;
  const [target, setTarget] = useState<EditTarget | null>(live);
  if (!target && live) setTarget(live);
  const [kindPicked, setKindPicked] = useState(false);
  const actions = useActions(onDone);

  const editTx = target?.type === "tx" ? target.tx : undefined;
  const editTr = target?.type === "transfer" ? target.tr : undefined;
  const tab: Tab = editTr ? "transfer" : editTx && !kindPicked ? editTx.type : tabProp;
  const title = editTr ? "Edit transfer" : editTx ? `Edit ${tab}` : TABS.find((t) => t.id === tab)!.title;

  const switcher = editTr ? null : (
    <SegmentedControl className="w-full">
      {TABS.filter((t) => !editTx || t.id !== "transfer").map((t) => {
        const on = tab === t.id;
        return (
          <SegmentedControlItem
            key={t.id}
            className={cn("flex-1", on && t.id === "expense" && "text-expense", on && t.id === "income" && "text-income")}
            data-checked={on ? "" : undefined}
            aria-pressed={on}
            onClick={() => {
              setKindPicked(true);
              setTab(t.id);
            }}
          >
            {t.label}
          </SegmentedControlItem>
        );
      })}
    </SegmentedControl>
  );

  let body: React.ReactNode;
  if (!data) body = <ScreenSkeleton rows={2} />;
  else if (editId && !target) body = <p className="text-muted-foreground text-sm">This entry no longer exists.</p>;
  else if (editTr && (!editTr.out || !editTr.in))
    body = (
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted-foreground text-sm">This transfer has only one side (older data), so it can&apos;t be edited. You can delete it.</p>
        <Button variant="destructive-outline" onClick={() => actions.deleteTransfer(editTr)} disabled={actions.busy}>
          <Trash2 />
          Delete transfer
        </Button>
      </div>
    );
  else {
    const n = activeAccounts(data).length;
    if (!target && (n === 0 || (tab === "transfer" && n < 2)))
      body = (
        <div className="flex flex-col gap-5">
          {n > 0 && switcher}
          <p className="text-muted-foreground text-sm">
            {n === 0 ? "Add an account first — every transaction belongs to one." : "A transfer needs two accounts. Add another one first."}
          </p>
        </div>
      );
    else if (tab === "transfer")
      body = (
        <TransferForm
          data={data}
          initial={editTr}
          defaultFromId={accountId}
          busy={actions.busy}
          actionsTarget={footer}
          switcher={switcher}
          onSubmit={(p) => (editTr ? actions.updateTransfer(data, editTr, p) : actions.createTransfer(data, p))}
          onDelete={editTr ? () => actions.deleteTransfer(editTr) : undefined}
        />
      );
    else
      body = (
        <TransactionForm
          data={data}
          kind={tab}
          initial={editTx}
          defaultAccountId={accountId}
          busy={actions.busy}
          actionsTarget={footer}
          switcher={switcher}
          onSubmit={(p) => (editTx ? actions.updateTx(data, editTx, p) : actions.createTx(data, p))}
          onDelete={editTx ? () => actions.deleteTx(editTx) : undefined}
        />
      );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {editTx?.notificationId && (
          <p className="flex items-center gap-1.5 text-muted-foreground text-xs" data-from-notification="">
            <BellRing className="size-3.5" aria-hidden />
            Added from a {editTx.sourceName || "bank"} notification
          </p>
        )}
      </DialogHeader>
      <DialogPanel>{body}</DialogPanel>
    </>
  );
}

/**
 * Saves through the data hooks; errors offer Retry (G1), deletes offer Undo. A new expense or income is saved in
 * the background (TNX-124): the form is already empty for the next one, the dialog stays open, the toast confirms.
 */
function useActions(onDone: () => void) {
  const createTx = useCreateTransaction();
  const updateTx = useUpdateTransaction();
  const deleteTx = useDeleteTransaction();
  const createTr = useCreateTransfer();
  const updateTr = useUpdateTransfer();
  const deleteTr = useDeleteTransfer();
  const restore = useRestoreTransactions();
  const busy = [updateTx, deleteTx, createTr, updateTr, deleteTr].some((m) => m.isPending);

  const run = async (work: () => Promise<unknown>, ok: string | null, fail: string, retry: () => void) => {
    try {
      await work();
      if (ok) toastManager.add({ type: "success", title: ok });
      onDone();
    } catch (e) {
      console.error(fail, e);
      errorToast(fail, retry);
    }
  };

  // One toast, one restore: a second click on the same Undo does nothing.
  const undoOnce = (items: ReturnType<typeof recreateInput>[]) => {
    let used = false;
    return () => {
      if (used) return;
      used = true;
      undo(items);
    };
  };
  const undo = (items: ReturnType<typeof recreateInput>[]) => {
    const again = () =>
      restore.mutateAsync(items).catch((e) => {
        console.error("Undo failed", e);
        errorToast("Couldn't restore it", again);
      });
    void again();
  };

  const actions = {
    busy,
    createTx: (data: FinanceData, p: TxPayload) => {
      const currency = data.accountById.get(p.accountId)!.currency;
      createTx
        .mutateAsync({ input: { ...p, tags: [] }, currency })
        .then(() => toastManager.add({ type: "success", title: p.type === "income" ? "Income added" : "Expense added", description: p.description }))
        .catch((e) => {
          console.error("Couldn't add it", e);
          errorToast("Couldn't add it", () => actions.createTx(data, p));
        });
    },
    updateTx: (data: FinanceData, tx: FinanceTx, p: TxPayload) => {
      const currency = data.accountById.get(p.accountId)!.currency;
      // Moved to an account in another currency: a stored USD rate follows it (plain entries have none).
      const rate = tx.exchangeRate !== undefined && currency !== tx.currency ? { exchangeRate: usdRate(data.rates, currency) } : {};
      void run(() => updateTx.mutateAsync({ id: tx.id, ...p, currency, ...rate }), "Changes saved", "Couldn't save the changes", () => actions.updateTx(data, tx, p));
    },
    deleteTx: (tx: FinanceTx) => {
      const back = recreateInput(tx);
      void run(
        async () => {
          await deleteTx.mutateAsync(tx.id);
          toastManager.add({ type: "success", title: "Transaction deleted", description: tx.description, actionProps: { children: "Undo", onClick: undoOnce([back]) } });
        },
        null,
        "Couldn't delete it",
        () => actions.deleteTx(tx),
      );
    },
    createTransfer: (data: FinanceData, p: TransferPayload) => {
      const ids = transferCategoryIds(data.categories);
      if (!ids) {
        toastManager.add({ type: "error", title: "Transfer categories are missing", description: "Open Categories once to create them, then try again." });
        return;
      }
      const from = data.accountById.get(p.fromId)!;
      const to = data.accountById.get(p.toId)!;
      void run(
        () => createTr.mutateAsync({ transfer: { from, to, amountFrom: p.amountFrom, amountTo: p.amountTo, fee: p.fee || undefined, date: p.date }, ...ids }),
        "Transfer added",
        "Couldn't add the transfer",
        () => actions.createTransfer(data, p),
      );
    },
    updateTransfer: (data: FinanceData, tr: TransferView, p: TransferPayload) => {
      const changes = {
        fromAccount: data.accountById.get(p.fromId),
        toAccount: data.accountById.get(p.toId),
        amountFrom: p.amountFrom,
        amountTo: p.amountTo,
        fee: p.fee || null,
        date: p.date,
      };
      void run(() => updateTr.mutateAsync({ transfer: tr, changes, accounts: data.accounts }), "Changes saved", "Couldn't save the transfer", () => actions.updateTransfer(data, tr, p));
    },
    deleteTransfer: (tr: TransferView) => {
      const back = [tr.out, tr.in].filter((t) => !!t).map((t) => recreateInput(t));
      void run(
        async () => {
          await deleteTr.mutateAsync(tr);
          toastManager.add({ type: "success", title: "Transfer deleted", actionProps: { children: "Undo", onClick: undoOnce(back) } });
        },
        null,
        "Couldn't delete the transfer",
        () => actions.deleteTransfer(tr),
      );
    },
  };
  return actions;
}
