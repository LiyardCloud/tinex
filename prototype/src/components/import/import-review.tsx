"use client";

import { useMemo, useState } from "react";
import { CircleHelp, FileText, Upload } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { AccountPicker, CategoryPicker } from "@/components/tinex/pickers";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { round2 } from "@/lib/finance";
import { BANK_FORMAT, BANK_LABEL, isDuplicate, type StatementRow } from "@/lib/import";
import { iconByName } from "@/lib/icons";
import type { CategoryKind, Currency, ImportBank, MockData } from "@/lib/mock/types";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

/** A statement row as the user shapes it before import. */
export interface ReviewRow extends StatementRow {
  categoryId: string | null;
  /** Category came from history and the user hasn't touched it. */
  auto: boolean;
}

export interface ReviewState {
  bank: ImportBank;
  fileName: string;
  accountId: string;
  rows: ReviewRow[];
  /** Include / exclude set by hand; otherwise new rows are in and duplicates out. */
  picked: Record<string, boolean>;
}

const dayTitle = (iso: string) => dateFmt({ weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const time = (iso: string) => dateFmt({ hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const short = (iso: string) => dateFmt({ day: "numeric", month: "short" }).format(new Date(iso));

/**
 * Step 2 of 3 — Review (IM1). Prod: a 5-row mini-preview on /import, then /import/preview with
 * select/deselect, a category side panel and an inline edit form; duplicates were skipped silently
 * and listed in an alert() after import.
 * Here: one review — the bank and account found from the file (both can be changed), every row with a
 * checkbox, category from history ("Auto"), rows with a new name ask for a category, already imported
 * rows sit in their own group, switched off. The summary and the Import button stay in view.
 */
export function ImportReview({
  data,
  state,
  onChange,
  onImport,
  onCancel,
}: {
  data: MockData;
  state: ReviewState;
  onChange: (s: ReviewState) => void;
  onImport: () => void;
  onCancel: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const account = data.accounts.find((a) => a.id === state.accountId);
  const currency: Currency = account?.currency ?? "UAH";
  const dup = useMemo(() => new Set(state.rows.filter((r) => isDuplicate(data, state.accountId, r)).map((r) => r.key)), [data, state.accountId, state.rows]);
  const included = (r: ReviewRow) => state.picked[r.key] ?? !dup.has(r.key);
  const fresh = state.rows.filter((r) => !dup.has(r.key));
  const old = state.rows.filter((r) => dup.has(r.key));
  const chosen = state.rows.filter(included);
  const missing = chosen.filter((r) => !r.categoryId).length;
  const spent = round2(chosen.filter((r) => r.kind === "expense").reduce((a, r) => a + r.amount, 0));
  const income = round2(chosen.filter((r) => r.kind === "income").reduce((a, r) => a + r.amount, 0));
  const dates = state.rows.map((r) => r.date).sort();
  const set = (patch: Partial<ReviewState>) => onChange({ ...state, ...patch });
  const setRow = (key: string, patch: Partial<ReviewRow>) => set({ rows: state.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
  const toggle = (r: ReviewRow) => set({ picked: { ...state.picked, [r.key]: !included(r) } });
  const allNew = fresh.every(included);
  const row = state.rows.find((r) => r.key === editing);

  const days = useMemo(() => {
    const m = new Map<string, ReviewRow[]>();
    for (const r of fresh) {
      const k = r.date.slice(0, 10);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.values()];
  }, [fresh]);

  const label = missing ? `Pick ${missing} ${missing === 1 ? "category" : "categories"} first` : chosen.length ? `Import ${chosen.length} ${chosen.length === 1 ? "transaction" : "transactions"}` : "Nothing selected";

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
      {(missing > 0 || old.length > 0) && (
        <ul className="flex flex-col gap-1 border-divider border-t pt-3 text-xs">
          {missing > 0 && (
            <li className="flex items-center gap-1.5 text-amber-400">
              <CircleHelp className="size-3.5" />
              {missing} new {missing === 1 ? "name needs" : "names need"} a category
            </li>
          )}
          {old.length > 0 && <li className="text-muted-foreground">{old.length} already imported · left out</li>}
        </ul>
      )}
      <Button size="lg" className="hidden w-full md:inline-flex" disabled={!chosen.length || missing > 0} onClick={onImport}>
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
              <IconTile icon={FileText} color={state.bank === "monobank" ? "#64748b" : "#16a34a"} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">{state.fileName}</p>
                <p className="truncate text-muted-foreground text-xs">
                  {BANK_LABEL[state.bank]} {BANK_FORMAT[state.bank]} · {short(dates[0])} – {short(dates[dates.length - 1])} · {state.rows.length} operations
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={onCancel}>
                Change file
              </Button>
            </div>
            <div>
              <FormLabel>Bank</FormLabel>
              <SegmentedControl className="w-full">
                {(["monobank", "privat"] as ImportBank[]).map((b) => (
                  <SegmentedControlItem key={b} className="flex-1" data-checked={state.bank === b ? "" : undefined} aria-pressed={state.bank === b} onClick={() => set({ bank: b })}>
                    {BANK_LABEL[b]}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              <p className="mt-1.5 text-muted-foreground text-xs">Found from the file. Change it if Tinex guessed wrong.</p>
            </div>
            <div>
              <FormLabel>Into account</FormLabel>
              <AccountPicker data={data} value={state.accountId} onChange={(accountId) => set({ accountId, picked: {} })} />
            </div>
          </WidgetCard>

          <div className="md:hidden">{summary}</div>

          <div className="flex items-center justify-between gap-3 px-1">
            <h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">New · {fresh.length}</h2>
            <Button size="xs" variant="ghost" onClick={() => set({ picked: { ...state.picked, ...Object.fromEntries(fresh.map((r) => [r.key, !allNew])) } })}>
              {allNew ? "Deselect all" : "Select all"}
            </Button>
          </div>

          {days.map((list) => (
            <WidgetCard key={list[0].date.slice(0, 10)} title={dayTitle(list[0].date)} list>
              {list.map((r) => (
                <Row key={r.key} data={data} r={r} currency={currency} on={included(r)} onToggle={() => toggle(r)} onOpen={() => setEditing(r.key)} />
              ))}
            </WidgetCard>
          ))}

          {old.length > 0 && (
            <WidgetCard title={`Already imported · ${old.length}`} action={<span className="text-muted-foreground text-xs">left out</span>} list>
              {old.map((r) => (
                <Row key={r.key} data={data} r={r} currency={currency} on={included(r)} onToggle={() => toggle(r)} onOpen={() => setEditing(r.key)} sub={`${short(r.date)}, ${time(r.date)} · already in ${account?.name ?? "this account"}`} />
              ))}
            </WidgetCard>
          )}
        </div>
        <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">{summary}</aside>
      </div>

      {/* Mobile: the import button stays above the bottom bar. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-surface-border border-t bg-background/85 px-4 py-3 backdrop-blur-md md:hidden">
        <Button size="lg" className="w-full" disabled={!chosen.length || missing > 0} onClick={onImport}>
          <Upload />
          {label}
        </Button>
      </div>

      <RowDialog
        data={data}
        row={row}
        onClose={() => setEditing(null)}
        onSave={(patch) => {
          if (row) setRow(row.key, patch);
          setEditing(null);
        }}
      />
    </>
  );
}

function Row({ data, r, currency, on, onToggle, onOpen, sub }: { data: MockData; r: ReviewRow; currency: Currency; on: boolean; onToggle: () => void; onOpen: () => void; sub?: string }) {
  const cat = data.categories.find((c) => c.id === r.categoryId);
  return (
    <div className={cn("flex items-center gap-1 pr-2 pl-4 transition-colors hover:bg-surface-hover", !on && "opacity-55")}>
      <Checkbox checked={on} onCheckedChange={onToggle} aria-label={`Import ${r.name}`} />
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pr-1 pl-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {cat ? (
          <IconTile icon={iconByName(cat.icon)} color={cat.color} />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 border-dashed text-amber-400">
            <CircleHelp className="size-5" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-sm">{r.name}</span>
          <span className={cn("block truncate text-xs", cat || sub ? "text-muted-foreground" : "text-amber-400")}>
            {sub ?? (
              <>
                {time(r.date)} · {cat ? cat.name : "Pick a category"}
                {cat && r.auto && <span className="ml-1.5 rounded bg-primary/15 px-1 py-px text-[10px] text-primary">Auto</span>}
              </>
            )}
          </span>
        </span>
        <Money amount={r.kind === "income" ? r.amount : -r.amount} currency={currency} sign="always" tone={r.kind === "income" ? "income" : "expense"} className="shrink-0 font-semibold text-sm" />
      </button>
    </div>
  );
}

/** Fix one row before import: name, expense or income, category. Prod had an inline form with a free-text currency. */
function RowDialog({ data, row, onClose, onSave }: { data: MockData; row?: ReviewRow; onClose: () => void; onSave: (p: Partial<ReviewRow>) => void }) {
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

function RowForm({ data, row, onSave }: { data: MockData; row: ReviewRow; onSave: (p: Partial<ReviewRow>) => void }) {
  const [v, setV] = useState({ name: row.name, kind: row.kind, categoryId: row.categoryId });
  const cats = data.categories.filter((c) => c.kind === v.kind);
  const valid = v.name.trim().length > 0 && !!v.categoryId;
  return (
    <>
      <DialogPanel className="flex flex-col gap-5">
        <Input aria-label="Name" value={v.name} onChange={(e) => setV((s) => ({ ...s, name: e.target.value }))} />
        <SegmentedControl className="w-full">
          {(["expense", "income"] as CategoryKind[]).map((k) => (
            <SegmentedControlItem key={k} className="flex-1" data-checked={v.kind === k ? "" : undefined} aria-pressed={v.kind === k} onClick={() => setV((s) => ({ ...s, kind: k, categoryId: s.kind === k ? s.categoryId : null }))}>
              {k === "expense" ? "Expense" : "Income"}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <div>
          <FormLabel>Category</FormLabel>
          <CategoryPicker categories={cats} value={v.categoryId} onChange={(categoryId) => setV((s) => ({ ...s, categoryId }))} />
          <p className="mt-2 text-muted-foreground text-xs">Next time “{v.name.trim() || row.name}” gets this category by itself.</p>
        </div>
      </DialogPanel>
      <DialogFooter variant="bare" className="block pt-5">
        <Button size="xl" className="w-full" disabled={!valid} onClick={() => onSave({ name: v.name.trim(), kind: v.kind, categoryId: v.categoryId, auto: false })}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
