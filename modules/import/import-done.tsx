"use client";

import Link from "next/link";
import { CircleCheck, Undo2 } from "lucide-react";
import { Panel } from "@/components/tinex/panel";
import { Button } from "@/components/ui/button";
import type { ImportBatch } from "@/core/models";
import { dateFmt } from "@/lib/date-format";
import type { FinanceData } from "@/modules/finance";
import { leftOf } from "./import-start";
import { BANK_FORMAT, BANK_LABEL, txCount } from "./logic";
import { useUndoImportFlow } from "./use-undo-import";

const short = (d: Date | string) => dateFmt({ day: "numeric", month: "short" }).format(new Date(d));

/**
 * Step 3 — Done (IM1 rev2). Prod: alert("Imported X, duplicates Y, failed Z") with the duplicate hashes, then
 * Transactions. Here: what was added and where, the period on its own line; under the card Open <account> /
 * Import another file / Undo this import.
 */
export function ImportDone({
  data,
  batch,
  undone,
  onUndone,
  onAgain,
}: {
  data: FinanceData;
  batch: ImportBatch;
  undone: boolean;
  onUndone: () => void;
  onAgain: () => void;
}) {
  const { undo, pending } = useUndoImportFlow();
  if (undone)
    return (
      <Panel className="p-8 md:max-w-xl">
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="font-semibold">Import undone</p>
          <Button size="sm" onClick={onAgain}>
            Import a file
          </Button>
        </div>
      </Panel>
    );
  const account = data.accountById.get(batch.accountId);
  return (
    <div className="flex flex-col gap-4 md:max-w-xl">
      {/* Panel wraps children in its own div only with a glow, so the column layout lives on the inner div. */}
      <Panel variant="tint" tint="#22c55e" className="p-6 md:p-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <CircleCheck className="size-10 text-income" />
          <p className="font-bold text-2xl tracking-tight">{txCount(batch.count)} added</p>
          <p className="text-muted-foreground text-sm">
            to {account?.name ?? "the account"} · {BANK_LABEL[batch.bank]} {BANK_FORMAT[batch.bank]}
            <br />
            {short(batch.from)} – {short(batch.to)}
          </p>
          {batch.skipped > 0 && <p className="text-muted-foreground text-xs">{batch.skipped} left out (already imported or unticked)</p>}
        </div>
      </Panel>
      <div className="flex flex-col gap-2 sm:flex-row">
        {account && (
          <Button size="lg" className="sm:flex-1" render={<Link href={`/accounts/${batch.accountId}`} />}>
            Open {account.name}
          </Button>
        )}
        <Button size="lg" variant="outline" className="sm:flex-1" onClick={onAgain}>
          Import another file
        </Button>
      </div>
      <Button
        variant="ghost"
        className="self-center"
        disabled={pending}
        onClick={async () => {
          if (await undo(batch, leftOf(data, batch.id))) onUndone();
        }}
      >
        <Undo2 />
        Undo this import
      </Button>
      <p className="px-1 text-center text-muted-foreground text-xs">Changed your mind later? Every import stays in Recent imports and can be undone there.</p>
    </div>
  );
}
