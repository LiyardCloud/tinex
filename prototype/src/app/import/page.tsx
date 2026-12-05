"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, FileUp, History, Undo2 } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { ImportReview, type ReviewState } from "@/components/import/import-review";
import { PageSkeleton } from "@/components/page";
import { IconTile } from "@/components/tinex/icon-tile";
import { Panel } from "@/components/tinex/panel";
import { Accordion, AccordionItem, AccordionPanel, AccordionTrigger } from "@/components/ui/accordion";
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
import { toastManager } from "@/components/ui/toast";
import { BANK_FORMAT, BANK_LABEL, categoryFromHistory, detectBank, guessAccount, isDuplicate, mockStatement } from "@/lib/import";
import { mockActions, useMockData } from "@/lib/mock/store";
import type { ImportBatch, MockData } from "@/lib/mock/types";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

type Step = { kind: "start"; error?: "format" | "empty" } | ({ kind: "review" } & ReviewState) | { kind: "done"; batchId: string };

const STEPS = ["File", "Review", "Done"] as const;
const short = (iso: string) => dateFmt({ day: "numeric", month: "short" }).format(new Date(iso));

/**
 * Import (IM1). Prod: pick bank (Trustee PDF / Monobank CSV / Privat PDF) → pick account → upload →
 * Parse → 5-row mini-preview → /import/preview → alert() with counts → Transactions. HomeBank QIF
 * lived on /import/qif with no link to it.
 * Here (decisions 01.12): three steps — drop a file (bank and account are found from it) → review →
 * done. Monobank CSV and Privat PDF only. Already imported rows show in the review, switched off.
 * Every import is kept in the history and can be undone as a whole.
 */
export default function ImportPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-40 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {data ? <Import data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Import({ data }: { data: MockData }) {
  const [step, setStep] = useState<Step>({ kind: "start" });
  const index = step.kind === "start" ? 0 : step.kind === "review" ? 1 : 2;

  const open = (file: File) => {
    const found = detectBank(file);
    if (!found.ok) return setStep({ kind: "start", error: found.reason });
    const accountId = guessAccount(data, found.bank);
    const rows = mockStatement(data, found.bank, accountId).map((r) => {
      const categoryId = categoryFromHistory(data, r.name, r.kind);
      return { ...r, categoryId, auto: !!categoryId };
    });
    setStep({ kind: "review", bank: found.bank, fileName: file.name, accountId, rows, picked: {} });
  };

  const run = (s: ReviewState) => {
    const chosen = s.rows.filter((r) => s.picked[r.key] ?? !isDuplicate(data, s.accountId, r));
    const dates = s.rows.map((r) => r.date).sort();
    const batchId = mockActions.importTransactions(
      { bank: s.bank, fileName: s.fileName, accountId: s.accountId, date: new Date().toISOString(), from: dates[0], to: dates[dates.length - 1], skipped: s.rows.length - chosen.length },
      chosen.map((r) => ({ kind: r.kind, amount: r.amount, name: r.name, categoryId: r.categoryId!, date: r.date })),
    );
    setStep({ kind: "done", batchId });
  };

  return (
    <>
      <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Import</h1>
        <ol className="flex items-center gap-2 text-xs" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2" aria-current={i === index ? "step" : undefined}>
              {i > 0 && <span className="h-px w-5 bg-surface-border" />}
              <span className={cn("flex items-center gap-1.5", i === index ? "font-medium text-foreground" : "text-muted-foreground")}>
                <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px] tabular-nums", i < index ? "bg-primary/20 text-primary" : i === index ? "bg-primary text-primary-foreground" : "bg-surface")}>{i + 1}</span>
                {s}
              </span>
            </li>
          ))}
        </ol>
      </header>

      {step.kind === "start" && <Start data={data} error={step.error} onFile={open} />}
      {step.kind === "review" && <ImportReview data={data} state={step} onChange={(s) => setStep({ kind: "review", ...s })} onImport={() => run(step)} onCancel={() => setStep({ kind: "start" })} />}
      {step.kind === "done" && <Done data={data} batchId={step.batchId} onAgain={() => setStep({ kind: "start" })} />}
    </>
  );
}

/* ---------- step 1 ---------- */

const ERRORS = {
  format: { title: "Tinex can't read this file", text: "Use a Monobank CSV or a PrivatBank PDF statement. Excel, QIF and other banks aren't supported yet." },
  empty: { title: "This file has no operations", text: "Check the period you exported — the statement looks empty." },
};

function Start({ data, error, onFile }: { data: MockData; error?: "format" | "empty"; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
      <div className="flex min-w-0 flex-col gap-5">
        <label
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files[0];
            if (f) onFile(f);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors focus-within:ring-2 focus-within:ring-ring",
            over ? "border-primary bg-primary/10" : error ? "border-destructive/50 bg-destructive/5" : "border-surface-border bg-surface hover:bg-surface-hover",
          )}
        >
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <FileUp className="size-6" />
          </span>
          <span className="font-semibold">Choose a statement</span>
          <span className="max-w-xs text-muted-foreground text-sm">Monobank CSV or PrivatBank PDF. Tinex finds the bank and the account; you check everything before it&apos;s added.</span>
          <span className="mt-1 inline-flex h-9 items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground text-sm">Choose file</span>
          <input
            ref={input}
            type="file"
            accept=".csv,.pdf"
            className="sr-only"
            aria-label="Statement file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = "";
            }}
          />
        </label>

        {error && (
          <div role="alert" className="flex gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4">
            <CircleAlert className="mt-0.5 size-4.5 shrink-0 text-destructive-foreground" />
            <div>
              <p className="font-medium text-sm">{ERRORS[error].title}</p>
              <p className="mt-0.5 text-muted-foreground text-xs">{ERRORS[error].text}</p>
            </div>
          </div>
        )}

        <HowTo />
      </div>
      <aside className="flex flex-col gap-4 md:sticky md:top-10">
        <HistoryCard data={data} />
      </aside>
    </div>
  );
}

/** Prod: a 7-step "Instructions" card plus a Monobank how-to. Here only the how-to, per bank, folded. */
function HowTo() {
  return (
    <WidgetCard title="How to get a statement" list>
      <Accordion>
        <AccordionItem value="mono" className="px-4">
          <AccordionTrigger>Monobank · CSV</AccordionTrigger>
          <AccordionPanel>
            <ol className="list-decimal space-y-1 pl-4 text-muted-foreground text-sm">
              <li>Open the card in the Monobank app → Statement.</li>
              <li>Pick the period and tap Share → CSV.</li>
              <li>Save the file and choose it here.</li>
            </ol>
          </AccordionPanel>
        </AccordionItem>
        <AccordionItem value="privat" className="px-4">
          <AccordionTrigger>PrivatBank · PDF</AccordionTrigger>
          <AccordionPanel>
            <ol className="list-decimal space-y-1 pl-4 text-muted-foreground text-sm">
              <li>Privat24 → the card → Statement.</li>
              <li>Pick the period → Download → PDF.</li>
              <li>Choose the PDF here.</li>
            </ol>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
    </WidgetCard>
  );
}

/* ---------- history ---------- */

/** New in v2 (IM1): prod had no history and no way back from a bad import. */
function HistoryCard({ data }: { data: MockData }) {
  const [undo, setUndo] = useState<ImportBatch | null>(null);
  return (
    <>
      <WidgetCard title="Recent imports" action={data.imports.length > 0 && <span className="text-muted-foreground text-xs">{data.imports.length}</span>} list>
        {data.imports.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-3 text-muted-foreground text-sm">
            <History className="size-4" /> Nothing imported yet.
          </p>
        ) : (
          data.imports.map((b) => <BatchRow key={b.id} data={data} b={b} onUndo={() => setUndo(b)} />)
        )}
      </WidgetCard>
      <UndoDialog data={data} batch={undo} onClose={() => setUndo(null)} />
    </>
  );
}

function BatchRow({ data, b, onUndo }: { data: MockData; b: ImportBatch; onUndo: () => void }) {
  const account = data.accounts.find((a) => a.id === b.accountId);
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <IconTile icon={FileUp} color={b.bank === "monobank" ? "#64748b" : "#16a34a"} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-sm">
          {b.imported} {b.imported === 1 ? "transaction" : "transactions"} · {account?.name ?? "Deleted account"}
        </p>
        <p className="truncate text-muted-foreground text-xs">
          {short(b.from)} – {short(b.to)} · {BANK_LABEL[b.bank]}
        </p>
      </div>
      <Button size="xs" variant="ghost" onClick={onUndo} aria-label={`Undo import of ${b.fileName}`}>
        <Undo2 />
        Undo
      </Button>
    </div>
  );
}

function UndoDialog({ data, batch, onClose }: { data: MockData; batch: ImportBatch | null; onClose: () => void }) {
  const left = batch ? data.transactions.filter((t) => t.importId === batch.id).length : 0;
  return (
    <AlertDialog open={!!batch} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Undo this import?</AlertDialogTitle>
          <AlertDialogDescription>
            {left} {left === 1 ? "transaction" : "transactions"} from {batch?.fileName} will be deleted, with any changes you made to them. You can import the file again later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              if (batch) mockActions.undoImport(batch.id);
              toastManager.add({ title: `Import undone · ${left} removed`, type: "success" });
              onClose();
            }}
          >
            Undo import
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

/* ---------- step 3 ---------- */

/** Prod: alert("Imported X, duplicates Y, failed Z") with the duplicate hashes, then Transactions. */
function Done({ data, batchId, onAgain }: { data: MockData; batchId: string; onAgain: () => void }) {
  const b = data.imports.find((x) => x.id === batchId);
  const [undo, setUndo] = useState(false);
  if (!b)
    return (
      <Panel className="p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="font-semibold">Import undone</p>
          <Button size="sm" onClick={onAgain}>
            Import a file
          </Button>
        </div>
      </Panel>
    );
  const account = data.accounts.find((a) => a.id === b.accountId);
  return (
    <div className="flex flex-col gap-4 md:max-w-xl">
      {/* Panel wraps children in its own div, so the column layout lives on the inner div. */}
      <Panel variant="tint" tint="#22c55e" className="p-6 md:p-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <CircleCheck className="size-10 text-income" />
          <p className="font-bold text-2xl tracking-tight">
            {b.imported} {b.imported === 1 ? "transaction" : "transactions"} added
          </p>
          <p className="text-muted-foreground text-sm">
            to {account?.name} · {BANK_LABEL[b.bank]} {BANK_FORMAT[b.bank]}
            <br />
            {short(b.from)} – {short(b.to)}
          </p>
          {b.skipped > 0 && <p className="text-muted-foreground text-xs">{b.skipped} left out (already imported or unticked)</p>}
        </div>
      </Panel>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" className="sm:flex-1" render={<Link href={`/accounts/${b.accountId}`} />}>
          Open {account?.name}
        </Button>
        <Button size="lg" variant="outline" className="sm:flex-1" onClick={onAgain}>
          Import another file
        </Button>
      </div>
      <Button variant="ghost" className="self-center" onClick={() => setUndo(true)}>
        <Undo2 />
        Undo this import
      </Button>
      <p className="px-1 text-center text-muted-foreground text-xs">Changed your mind later? Every import stays in Recent imports and can be undone there.</p>
      <UndoDialog data={data} batch={undo ? b : null} onClose={() => setUndo(false)} />
    </div>
  );
}
