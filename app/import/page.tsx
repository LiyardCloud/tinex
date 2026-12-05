"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { toastManager } from "@/components/ui/toast";
import type { ImportBatch } from "@/core/models";
import { useFinanceData, useImportBatchesQuery, useImportedHashes, useImportStatement } from "@/hooks/data";
import { cn } from "@/lib/utils";
import type { FinanceData } from "@/modules/finance";
import {
  BANK_LABEL,
  buildReviewRows,
  guessAccount,
  ImportDone,
  ImportReview,
  isIncluded,
  type ReadError,
  readStatement,
  RecentImports,
  type ReviewState,
  StatementDropzone,
  StatementHowTo,
  statementPeriod,
  takeSharedFile,
} from "@/modules/import";

type Step = { kind: "start"; error?: ReadError } | ({ kind: "review" } & ReviewState) | { kind: "done"; batch: ImportBatch; undone: boolean };

const STEPS = ["File", "Review", "Done"] as const;

/**
 * Import (IM1 + rev2). Prod: pick bank (Trustee PDF / Monobank CSV / Privat PDF) → pick account → upload →
 * Parse → 5-row mini-preview → /import/preview → a toast with counts → Transactions. HomeBank QIF lived on
 * /import/qif with no link to it.
 * Here (decisions 01.12): three steps — drop a file (bank and account are found from it) → review → done.
 * Monobank CSV and PrivatBank PDF only. Already imported rows show in the review, switched off. Every import is
 * kept in Recent imports and can be undone as a whole. A file shared to the app (PWA share target) opens here too.
 */
export default function ImportPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-40 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <Suspense fallback={<ScreenSkeleton rows={4} />}>
        <ImportScreen />
      </Suspense>
    </div>
  );
}

function ImportScreen() {
  const { data, error, retry } = useFinanceData();
  const batches = useImportBatchesQuery();
  if (error) return <LoadError onRetry={retry} />;
  if (!data) return <ScreenSkeleton rows={4} />;
  return <Import data={data} batches={batches.data ?? []} />;
}

function Import({ data, batches }: { data: FinanceData; batches: ImportBatch[] }) {
  const [step, setStep] = useState<Step>({ kind: "start" });
  const [busy, setBusy] = useState(false);
  const importedHashes = useImportedHashes();
  const save = useImportStatement();
  const index = step.kind === "start" ? 0 : step.kind === "review" ? 1 : 2;

  const open = async (file: File) => {
    setBusy(true);
    try {
      const read = await readStatement(file);
      if (!read.ok) return setStep({ kind: "start", error: read.reason });
      const imported = await importedHashes(read.bank);
      const rows = buildReviewRows(read.rows, imported, { transactions: data.transactions, categories: data.categories });
      setStep({
        kind: "review",
        bank: read.bank,
        fileName: file.name,
        currency: read.currency,
        accountId: guessAccount(data.accounts, read.bank, read.currency),
        rows,
        picked: {},
      });
    } catch (err) {
      console.error("Failed to open statement:", err);
      setStep({ kind: "start", error: "failed" });
    } finally {
      setBusy(false);
    }
  };

  const run = async (s: ReviewState) => {
    const account = data.accountById.get(s.accountId);
    const period = statementPeriod(s.rows);
    if (!account || !period) return;
    const chosen = s.rows.filter((r) => isIncluded(r, s.picked) && r.categoryId);
    try {
      const batch = await save.mutateAsync({
        batch: { accountId: s.accountId, bank: s.bank, fileName: s.fileName, count: chosen.length, skipped: s.rows.length - chosen.length, ...period },
        currency: account.currency,
        sourceName: BANK_LABEL[s.bank],
        rows: chosen.map((r) => ({
          date: new Date(r.date),
          description: r.name,
          merchantName: r.original,
          amount: r.amount,
          type: r.kind,
          categoryId: r.categoryId!,
          hash: r.hash,
        })),
      });
      setStep({ kind: "done", batch, undone: false });
    } catch (err) {
      console.error("Failed to import statement:", err);
      toastManager.add({
        type: "error",
        title: "Couldn't import the statement",
        description: "Check your connection and try again.",
        actionProps: { children: "Retry", onClick: () => run(s) },
      });
    }
  };

  useSharedFile(open, (error) => setStep({ kind: "start", error }));

  return (
    <>
      <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Import</h1>
        <ol className="flex items-center gap-2 text-xs" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2" aria-current={i === index ? "step" : undefined}>
              {i > 0 && <span className="h-px w-5 bg-surface-border" />}
              <span className={cn("flex items-center gap-1.5", i === index ? "font-medium text-foreground" : "text-muted-foreground")}>
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full text-[11px] tabular-nums",
                    i < index ? "bg-primary/20 text-primary" : i === index ? "bg-primary text-primary-foreground" : "bg-surface",
                  )}
                >
                  {i + 1}
                </span>
                {s}
              </span>
            </li>
          ))}
        </ol>
      </header>

      {step.kind === "start" && (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <StatementDropzone error={step.error} busy={busy} onFile={open} />
            <StatementHowTo />
          </div>
          <aside className="flex flex-col gap-4 md:sticky md:top-10">
            <RecentImports data={data} batches={batches} />
          </aside>
        </div>
      )}
      {step.kind === "review" && (
        <ImportReview
          data={data}
          state={step}
          importing={save.isPending}
          onChange={(s) => setStep({ kind: "review", ...s })}
          onImport={() => run(step)}
          onCancel={() => setStep({ kind: "start" })}
        />
      )}
      {step.kind === "done" && (
        <ImportDone
          data={data}
          batch={step.batch}
          undone={step.undone}
          onUndone={() => setStep({ ...step, undone: true })}
          onAgain={() => setStep({ kind: "start" })}
        />
      )}
    </>
  );
}

/**
 * PWA share target: public/sw.js keeps a shared statement in the cache and opens /import?shared_file=<key>
 * (or posts FILE_SHARED to an open window); ?error=true when the share failed. Each file opens once.
 */
function useSharedFile(open: (f: File) => void, fail: (e: ReadError) => void) {
  const params = useSearchParams();
  const handled = useRef(new Set<string>());
  const latest = useRef({ open, fail });
  useEffect(() => {
    latest.current = { open, fail };
  });

  useEffect(() => {
    const take = async (key: string) => {
      if (handled.current.has(key)) return;
      handled.current.add(key);
      try {
        const file = await takeSharedFile(key);
        if (file) latest.current.open(file);
      } catch (err) {
        console.error("Couldn't load the shared file:", err);
        latest.current.fail("failed");
      }
    };
    const shared = params.get("shared_file");
    if (shared) take(shared);
    else if (params.get("error") === "true") latest.current.fail("failed");

    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "FILE_SHARED" && typeof event.data.fileUrl === "string") take(event.data.fileUrl);
    };
    sw?.addEventListener("message", onMessage);
    return () => sw?.removeEventListener("message", onMessage);
  }, [params]);
}
