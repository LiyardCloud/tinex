"use client";

import { useState } from "react";
import { CircleAlert, FileUp, History, Undo2 } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Accordion, AccordionItem, AccordionPanel, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { ImportBatch } from "@/core/models";
import { dateFmt } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import type { FinanceData } from "@/modules/finance";
import { BANK_COLOR, BANK_LABEL, txCount } from "./logic";
import type { ReadError } from "./read-statement";
import { useUndoImportFlow } from "./use-undo-import";

const short = (d: Date | string) => dateFmt({ day: "numeric", month: "short" }).format(new Date(d));

const ERRORS: Record<ReadError, { title: string; text: string }> = {
  format: { title: "Tinex can't read this file", text: "Use a Monobank CSV or a PrivatBank PDF statement. Excel, QIF and other banks aren't supported yet." },
  empty: { title: "This file has no operations", text: "Check the period you exported — the statement looks empty." },
  failed: { title: "Couldn't read this file", text: "Something went wrong while reading it. Check the connection and choose the file again." },
};

/** Step 1 — drop a statement (IM1). The bank is found from the file content, never from the extension. */
export function StatementDropzone({ error, busy, onFile }: { error?: ReadError; busy: boolean; onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  return (
    <>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f && !busy) onFile(f);
        }}
        aria-busy={busy}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors focus-within:ring-2 focus-within:ring-ring",
          over ? "border-primary bg-primary/10" : error ? "border-destructive/50 bg-destructive/5" : "border-surface-border bg-surface hover:bg-surface-hover",
          busy && "pointer-events-none opacity-70",
        )}
      >
        <span className="flex size-12 items-center justify-center rounded-xl bg-primary/15 text-primary">{busy ? <Spinner className="size-6" /> : <FileUp className="size-6" />}</span>
        <span className="font-semibold">{busy ? "Reading the statement…" : "Choose a statement"}</span>
        <span className="max-w-xs text-muted-foreground text-sm">
          Monobank CSV or PrivatBank PDF. Tinex finds the bank and the account; you check everything before it&apos;s added.
        </span>
        <span className="mt-1 inline-flex h-9 items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground text-sm">Choose file</span>
        <Input
          unstyled
          nativeInput
          type="file"
          accept=".csv,.pdf,text/csv,application/pdf"
          className="sr-only"
          aria-label="Statement file"
          disabled={busy}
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
    </>
  );
}

/** Prod: a 7-step «Instructions» card plus a Monobank how-to. Here only the how-to, per bank, folded. */
export function StatementHowTo() {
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

/** How many of an import's transactions still exist (some may have been deleted by hand since). */
export const leftOf = (data: FinanceData, batchId: string) => data.transactions.filter((t) => t.importId === batchId).length;

/** New in v2 (IM1): prod had no history and no way back from a bad import. */
export function RecentImports({ data, batches }: { data: FinanceData; batches: ImportBatch[] }) {
  const { undo, pending } = useUndoImportFlow();
  return (
    <WidgetCard title="Recent imports" action={batches.length > 0 && <span className="text-muted-foreground text-xs">{batches.length}</span>} list>
      {batches.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-3 text-muted-foreground text-sm">
          <History className="size-4" /> Nothing imported yet.
        </p>
      ) : (
        batches.map((b) => {
          const account = data.accountById.get(b.accountId);
          return (
            <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
              <IconTile icon={FileUp} color={BANK_COLOR[b.bank] ?? BANK_COLOR.monobank} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">
                  {txCount(b.count)} · {account?.name ?? "Deleted account"}
                </p>
                <p className="truncate text-muted-foreground text-xs">
                  {short(b.from)} – {short(b.to)} · {BANK_LABEL[b.bank] ?? b.bank}
                </p>
              </div>
              <Button size="xs" variant="ghost" disabled={pending} onClick={() => undo(b, leftOf(data, b.id))} aria-label={`Undo import of ${b.fileName}`}>
                <Undo2 />
                Undo
              </Button>
            </div>
          );
        })
      )}
    </WidgetCard>
  );
}
