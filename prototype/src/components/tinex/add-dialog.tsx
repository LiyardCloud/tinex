"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { useMockData } from "@/lib/mock/store";
import type { Transaction } from "@/lib/mock/types";
import { cn } from "@/lib/utils";
import { TransactionForm } from "./transaction-form";
import { TransferForm } from "./transfer-form";

type Mode = "transaction" | "transfer";
type Tab = "expense" | "income" | "transfer";
const TABS: { id: Tab; label: string; title: string }[] = [
  { id: "expense", label: "Expense", title: "New expense" },
  { id: "income", label: "Income", title: "New income" },
  { id: "transfer", label: "Transfer", title: "New transfer" },
];

type OpenOpts = { mode?: Mode; accountId?: string; /** Edit this transaction (same dialog and form as Add — TNX-41). */ edit?: Transaction };
const Ctx = createContext<{ open: (o?: OpenOpts) => void }>({ open: () => {} });

/** Opens the add dialog from anywhere (FAB, sidebar, account page, keyboard "N"). */
export const useAddDialog = () => useContext(Ctx);

/**
 * Add expense / income / transfer. Phones: sticks to the bottom like a sheet.
 * Desktop: wide centered dialog in two columns (prod sheets stretched to full width — TNX-77).
 * One switch for all three types (brainstorm 30.11: two stacked switches looked odd).
 */
export function AddDialogProvider({ children }: { children: React.ReactNode }) {
  const data = useMockData();
  const [state, setState] = useState<{ open: boolean; tab: Tab; accountId?: string; edit?: Transaction; key: number }>({ open: false, tab: "expense", key: 0 });
  const open = useCallback((o?: OpenOpts) => {
    const tab: Tab = o?.edit ? o.edit.kind : o?.mode === "transfer" ? "transfer" : "expense";
    setState((s) => ({ open: true, tab, accountId: o?.accountId, edit: o?.edit, key: s.key + 1 }));
  }, []);
  const close = () => setState((s) => ({ ...s, open: false }));
  const value = useMemo(() => ({ open }), [open]);
  // The form portals its buttons here: they stay put while the form scrolls.
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  // Rendered by the form as the first row of its left column (I4: the side panel lines up with it).
  const switcher = (
    <SegmentedControl className="w-full">
      {TABS.filter((t) => !state.edit || t.id !== "transfer").map((t) => {
        const on = state.tab === t.id;
        return (
          <SegmentedControlItem
            key={t.id}
            className={cn("flex-1", on && t.id === "expense" && "text-expense", on && t.id === "income" && "text-income")}
            data-checked={on ? "" : undefined}
            aria-pressed={on}
            onClick={() => setState((s) => ({ ...s, tab: t.id }))}
          >
            {t.label}
          </SegmentedControlItem>
        );
      })}
    </SegmentedControl>
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog open={state.open} onOpenChange={(o) => !o && close()}>
        <DialogPopup className="sm:max-w-xl md:max-w-4xl [&_[data-slot=scroll-area-scrollbar]]:hidden">
          <DialogHeader>
            <DialogTitle>{state.edit ? `Edit ${state.tab}` : TABS.find((t) => t.id === state.tab)!.title}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {data && (data.accounts.length === 0 || (state.tab === "transfer" && data.accounts.length < 2)) ? (
              <div className="flex flex-col gap-5">
                {data.accounts.length > 0 && switcher}
                <p className="text-muted-foreground text-sm">
                  {data.accounts.length === 0 ? "Add an account first — every transaction belongs to one." : "A transfer needs two accounts. Add another one first."}
                </p>
              </div>
            ) : (
              data &&
              (state.tab === "transfer" ? (
                <TransferForm key={state.key} data={data} onDone={close} onCancel={close} actionsTarget={footer} switcher={switcher} />
              ) : (
                <TransactionForm key={state.key} kind={state.tab} data={data} initial={state.edit} defaultAccountId={state.accountId} onDone={close} onCancel={close} actionsTarget={footer} switcher={switcher} />
              ))
            )}
          </DialogPanel>
          {/* 24px above the button (20 + the panel's bottom inset), same as its side and bottom inset (I4). */}
          <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
        </DialogPopup>
      </Dialog>
    </Ctx.Provider>
  );
}
