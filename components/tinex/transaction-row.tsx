"use client";

import Link from "next/link";
import { ArrowLeftRight, BellRing, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFormat } from "@/lib/prefs";
import { iconByName } from "@/lib/icons";
import type { TransactionRowData } from "@/lib/view-types";
import { IconTile } from "./icon-tile";
import { Money } from "./money";

const TRANSFER_COLOR = "#64748b";

/**
 * One row for a transaction or a transfer. Prod look: category color bar on the left,
 * icon tile, name, "time · account · category", signed amount on the right.
 * Rows are links (prod rows were not — TNX-39). Future items are dimmed and marked.
 * The caller (modules/finance, TNX-88) gives the signed amount and names; the row only renders. A bell marks a
 * transaction added by itself from a bank notification (TNX-132).
 */
export function TransactionRow({
  row,
  href,
  onSelect,
  selected = false,
}: {
  row: TransactionRowData;
  href?: string;
  /** Row is a button (opens the edit dialog). */
  onSelect?: () => void;
  selected?: boolean;
}) {
  const f = useFormat();
  const isFuture = new Date(row.date) > new Date();
  const color = row.isTransfer ? TRANSFER_COLOR : (row.color ?? TRANSFER_COLOR);
  const icon = row.isTransfer ? ArrowLeftRight : iconByName(row.icon);
  const title = row.title;
  const meta = [f.time(row.date), ...row.meta];
  const pct = row.marketDeltaPct;
  const note =
    pct === undefined ? null : (
      <span className={cn("text-xs", pct < -0.05 ? "text-warning-foreground" : "text-muted-foreground")}>
        {pct < -0.05 ? `${Math.abs(pct).toFixed(1)}% below market` : "at market rate"}
      </span>
    );
  const amount = row.received ? (
    <span className="flex flex-col items-end">
      <Money amount={Math.abs(row.amount)} currency={row.currency} sign="none" className="font-semibold text-sm" />
      {row.received.currency !== row.currency && (
        <Money amount={row.received.amount} currency={row.received.currency} sign="none" tone="muted" className="text-xs" />
      )}
    </span>
  ) : (
    <Money amount={row.amount} currency={row.currency} sign="always" tone="auto" className="font-semibold text-sm" />
  );

  const body = (
    <>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: `linear-gradient(to bottom, ${color}, color-mix(in srgb, ${color} 50%, transparent))` }} />
      <IconTile icon={icon} color={color} className="ms-2" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{title}</span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
          {isFuture && <Clock className="size-3 shrink-0" aria-label="Pending" />}
          {row.fromNotification && <BellRing className="size-3 shrink-0" aria-label="Added from a bank notification" />}
          <span className="truncate">{meta.join(" · ")}</span>
        </span>
        {note && <span className="mt-0.5 block">{note}</span>}
      </span>
      <span className="shrink-0 text-right">
        {amount}
        {isFuture && <span className="block text-[11px] text-muted-foreground">pending</span>}
      </span>
    </>
  );

  const cls = cn(
    "relative flex items-center gap-3 overflow-hidden p-3 outline-none transition-colors",
    "hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    isFuture && "opacity-60",
    selected && "bg-surface-hover",
  );

  return href ? (
    <Link href={href} data-tx-row="" className={cls} aria-current={selected ? "true" : undefined} scroll={false}>
      {body}
    </Link>
  ) : onSelect ? (
    <button type="button" data-tx-row="" onClick={onSelect} className={cn(cls, "w-full text-left")}>
      {body}
    </button>
  ) : (
    <div data-tx-row="" className={cls}>{body}</div>
  );
}
