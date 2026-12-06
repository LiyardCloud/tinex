"use client";

import { useMemo, useState } from "react";
import { CircleHelp, FileText, TriangleAlert, Upload } from "lucide-react";
import { FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { AccountPicker, CategoryPicker } from "@/components/tinex/pickers";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import type { CategoryType, Currency } from "@/core/models";
import { dateFmt, shortDate } from "@/lib/date-format";
import { iconByName } from "@/lib/icons";
import { useFormat } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { type FinanceData, pickableCategories } from "@/modules/finance";
import { pickerAccounts } from "@/modules/transactions/form-logic";
import {
  BANK_COLOR,
  BANK_FORMAT,
  BANK_LABEL,
  editRow,
  groupByDay,
  type ImportBank,
  importLabel,
  isIncluded,
  type ReviewRow,
  reviewTotals,
  withNotificationMatches,
  statementPeriod,
} from "./logic";

export interface ReviewState {
  bank: ImportBank;
  fileName: string;
  /** Currency the statement is in (Monobank / PrivatBank cards: UAH). */
  currency: string;
  accountId: string;
  rows: ReviewRow[];
  /** Include / exclude set by hand; otherwise new rows are in and already imported ones out. */
  picked: Record<string, boolean>;
}

const dayTitle = (iso: string) => dateFmt({ weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

/**
 * Step 2 of 3 — Review (IM1). Prod: a 5-row mini-preview on /import, then /import/preview with
 * select / deselect, a category side panel and an inline edit form; duplicates were skipped silently and listed
 * after the import.
 * Here: the account found from the file (cards to switch), every row with a checkbox, category from history
 * («Auto»), rows with a new name ask for a category, already imported rows in their own group, switched off.
 * The summary and the Import button stay in view.
 */
export function ImportReview({
  data,
  state,
  importing,
  onChange,
  onImport,
  onCancel,
}: {
  data: FinanceData;
  state: ReviewState;
  importing: boolean;
  onChange: (s: ReviewState) => void;
  onImport: () => void;
  onCancel: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const accounts = useMemo(() => pickerAccounts(data), [data]);
  const account = data.accountById.get(state.accountId);
  const currency: Currency = account?.currency ?? (state.currency as Currency);
  const totals = reviewTotals(state.rows, state.picked);
  const { chosen, fresh, old, notified, missing, spent, income } = totals;
  const period = statementPeriod(state.rows);
  const days = useMemo(() => groupByDay(fresh), [fresh]);
  const set = (patch: Partial<ReviewState>) => onChange({ ...state, ...patch });
  const toggle = (r: ReviewRow) => set({ picked: { ...state.picked, [r.key]: !isIncluded(r, state.picked) } });
  const allNew = fresh.length > 0 && fresh.every((r) => isIncluded(r, state.picked));
  const row = state.rows.find((r) => r.key === editing);
  const label = importLabel(totals);
  const blocked = !chosen.length || missing > 0 || importing || !account;

  const summary = (
    <WidgetCard title="To import" className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">
          {chosen.length} of {state.rows.length} selected
        </p>
        <div className="mt-1 grid grid-cols-2 gap-3">
          <div>
            <p className="text-muted-foreground text-xs">Spent</p>
            <Money amount={-spent} currency={currency} tone={spent ? "expense" : "muted"} className="font-semibold text-lg" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Income</p>
            <Money amount={income} currency={currency} sign="always" tone={income ? "income" : "muted"} className="font-semibold text-lg" />
          </div>
        </div>
      </div>
      {(missing > 0 || old.length > 0 || notified.length > 0) && (
        <ul className="flex flex-col gap-1 border-divider border-t pt-3 text-xs">
          {missing > 0 && (
            <li className="flex items-center gap-1.5 text-warning-foreground">
              <CircleHelp className="size-3.5" />
              {missing} new {missing === 1 ? "name needs" : "names need"} a category
            </li>
          )}
          {old.length > 0 && <li className="text-muted-foreground">{old.length} already imported · left out</li>}
          {notified.length > 0 && <li className="text-muted-foreground">{notified.length} already added from notifications · left out</li>}
        </ul>
      )}
      <Button size="lg" className="hidden w-full md:inline-flex" disabled={blocked} loading={importing} onClick={onImport}>
        <Upload />
        {label}
      </Button>
    </WidgetCard>
  );

  return (
    <>
      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <WidgetCard title="Statement" className="flex flex-col gap-4 p-4">
            <div className="flex items-center gap-3">
              <IconTile icon={FileText} color={BANK_COLOR[state.bank]} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">{state.fileName}</p>
                <p className="truncate text-muted-foreground text-xs">
                  {BANK_LABEL[state.bank]} {BANK_FORMAT[state.bank]}
                  {period && ` · ${shortDate(period.from)} – ${shortDate(period.to)}`} · {state.rows.length} {state.rows.length === 1 ? "operation" : "operations"}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={onCancel} disabled={importing}>
                Change file
              </Button>
            </div>
            <div>
              <FormLabel>Into account</FormLabel>
              <AccountPicker accounts={accounts} value={state.accountId} onChange={(accountId) => set({ accountId, rows: withNotificationMatches(state.rows, data.transactions, accountId) })} label="Into account" />
              {account && account.currency !== state.currency && (
                <p className="mt-2 flex items-start gap-1.5 text-warning-foreground text-xs">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" />
                  The statement is in {state.currency}, {account.name} is in {account.currency}. Amounts are added as they are, without conversion.
                </p>
              )}
            </div>
          </WidgetCard>

          <div className="md:hidden">{summary}</div>

          {fresh.length > 0 && (
            <div className="flex items-center justify-between gap-3 px-1">
              <h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">New · {fresh.length}</h2>
              <Button size="xs" variant="ghost" onClick={() => set({ picked: { ...state.picked, ...Object.fromEntries(fresh.map((r) => [r.key, !allNew])) } })}>
                {allNew ? "Deselect all" : "Select all"}
              </Button>
            </div>
          )}

          {days.map((d) => (
            <WidgetCard key={d.key} title={dayTitle(d.rows[0].date)} list>
              {d.rows.map((r) => (
                <Row key={r.key} data={data} r={r} currency={currency} on={isIncluded(r, state.picked)} onToggle={() => toggle(r)} onOpen={() => setEditing(r.key)} />
              ))}
            </WidgetCard>
          ))}

          {old.length > 0 && (
            <WidgetCard title={`Already imported · ${old.length}`} action={<span className="text-muted-foreground text-xs">left out</span>} list>
              {old.map((r) => (
                <Row key={r.key} data={data} r={r} currency={currency} on={isIncluded(r, state.picked)} onToggle={() => toggle(r)} onOpen={() => setEditing(r.key)} duplicate />
              ))}
            </WidgetCard>
          )}

          {notified.length > 0 && (
            <WidgetCard title={`Already added from notifications · ${notified.length}`} action={<span className="text-muted-foreground text-xs">left out</span>} list>
              {notified.map((r) => (
                <Row key={r.key} data={data} r={r} currency={currency} on={isIncluded(r, state.picked)} onToggle={() => toggle(r)} onOpen={() => setEditing(r.key)} duplicate />
              ))}
            </WidgetCard>
          )}
        </div>
        <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">{summary}</aside>
      </div>

      {/* Mobile: the import button stays above the bottom bar. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-surface-border border-t bg-background/85 px-4 py-3 backdrop-blur-md md:hidden">
        <Button size="lg" className="w-full" disabled={blocked} loading={importing} onClick={onImport}>
          <Upload />
          {label}
        </Button>
      </div>

      <RowDialog
        data={data}
        row={row}
        onClose={() => setEditing(null)}
        onSave={(patch) => {
          if (row) set({ rows: state.rows.map((r) => (r.key === row.key ? editRow(r, patch) : r)) });
          setEditing(null);
        }}
      />
    </>
  );
}

function Row({
  data,
  r,
  currency,
  on,
  onToggle,
  onOpen,
  duplicate = false,
}: {
  data: FinanceData;
  r: ReviewRow;
  currency: Currency;
  on: boolean;
  onToggle: () => void;
  onOpen: () => void;
  duplicate?: boolean;
}) {
  const f = useFormat();
  const cat = data.categories.find((c) => c.id === r.categoryId);
  let sub: string | null = null;
  if (duplicate && r.notificationOf && r.duplicateOf === undefined) {
    const added = data.transactions.find((t) => t.id === r.notificationOf);
    sub = `${shortDate(r.date)}, ${f.time(r.date)} · already added from ${added?.sourceName ? `a ${added.sourceName}` : "a bank"} notification`;
  } else if (duplicate) {
    const existing = r.duplicateOf ? data.transactions.find((t) => t.id === r.duplicateOf) : undefined;
    const where = existing ? data.accountById.get(existing.accountId)?.name : undefined;
    sub = `${shortDate(r.date)}, ${f.time(r.date)} · ${where ? `already in ${where}` : "imported before"}`;
  }
  return (
    <div className={cn("flex items-center gap-1 pr-2 pl-4 transition-colors hover:bg-surface-hover", !on && "opacity-55")}>
      <Checkbox checked={on} onCheckedChange={onToggle} aria-label={`Import ${r.name}`} />
      <Button
        variant="ghost"
        onClick={onOpen}
        aria-label={`Edit ${r.name} before import`}
        className="h-auto min-w-0 flex-1 justify-start gap-3 whitespace-normal py-2.5 pr-1 pl-3 text-left font-normal hover:bg-transparent sm:h-auto"
      >
        {cat ? (
          <IconTile icon={iconByName(cat.icon)} color={cat.color} className="[&_svg]:size-5!" />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-warning/60 border-dashed text-warning-foreground">
            <CircleHelp className="size-5" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-sm">{r.name}</span>
          <span className={cn("block truncate text-xs", cat || sub ? "text-muted-foreground" : "text-warning-foreground")}>
            {sub ?? (
              <>
                {f.time(r.date)} · {cat ? cat.name : "Pick a category"}
                {cat && r.auto && <span className="ml-1.5 rounded bg-primary/15 px-1 py-px text-[10px] text-primary">Auto</span>}
              </>
            )}
          </span>
        </span>
        <Money
          amount={r.kind === "income" ? r.amount : -r.amount}
          currency={currency}
          sign="always"
          tone={r.kind === "income" ? "income" : "expense"}
          className="shrink-0 font-semibold text-sm"
        />
      </Button>
    </div>
  );
}

type RowPatch = { name: string; kind: CategoryType; categoryId: string | null };

/** Fix one row before import: name, expense or income, category. Prod had an inline form with a free-text currency. */
function RowDialog({ data, row, onClose, onSave }: { data: FinanceData; row?: ReviewRow; onClose: () => void; onSave: (p: RowPatch) => void }) {
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogPopup className="sm:max-w-lg [&_[data-slot=scroll-area-scrollbar]]:hidden">
        <DialogHeader>
          <DialogTitle>Before import</DialogTitle>
        </DialogHeader>
        {row && <RowForm key={row.key} data={data} row={row} onSave={onSave} />}
      </DialogPopup>
    </Dialog>
  );
}

function RowForm({ data, row, onSave }: { data: FinanceData; row: ReviewRow; onSave: (p: RowPatch) => void }) {
  const [v, setV] = useState<RowPatch>({ name: row.name, kind: row.kind, categoryId: row.categoryId });
  const cats = pickableCategories(data.categories).filter((c) => c.type === v.kind);
  const valid = v.name.trim().length > 0 && !!v.categoryId;
  return (
    <>
      <DialogPanel className="flex flex-col gap-5">
        <Input aria-label="Name" value={v.name} onChange={(e) => setV((s) => ({ ...s, name: e.target.value }))} />
        <SegmentedControl className="w-full">
          {(["expense", "income"] as CategoryType[]).map((k) => (
            <SegmentedControlItem
              key={k}
              className="flex-1"
              data-checked={v.kind === k ? "" : undefined}
              aria-pressed={v.kind === k}
              onClick={() => setV((s) => ({ ...s, kind: k, categoryId: s.kind === k ? s.categoryId : null }))}
            >
              {k === "expense" ? "Expense" : "Income"}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <div>
          <FormLabel>Category</FormLabel>
          <CategoryPicker categories={cats} value={v.categoryId} onChange={(categoryId) => setV((s) => ({ ...s, categoryId }))} />
          {/* The history rule matches the statement name (saved as merchantName), so that is the name it learns. */}
          <p className="mt-2 text-muted-foreground text-xs">Next time “{row.original}” gets this category by itself.</p>
        </div>
      </DialogPanel>
      <DialogFooter variant="bare" className="block pt-5">
        <Button size="xl" className="w-full" disabled={!valid} onClick={() => onSave(v)}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
