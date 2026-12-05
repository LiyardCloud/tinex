"use client";

import Link from "next/link";
import { ArrowLeftRight, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFormat, usePrefs } from "@/lib/prefs";
import { iconByName } from "@/lib/icons";
import { signedAmount, type FeedItem } from "@/lib/finance";
import type { MockData } from "@/lib/mock/types";
import { convert } from "@/lib/rates";
import { IconTile } from "./icon-tile";
import { Money } from "./money";

const TRANSFER_COLOR = "#64748b";

/**
 * One row for a transaction or a transfer. Prod look: category color bar on the left,
 * icon tile, name, "time · account · category", signed amount on the right.
 * Rows are links (prod rows were not — TNX-39). Future items are dimmed and marked.
 */
export function TransactionRow({
  data,
  item,
  accountId,
  href,
  onSelect,
  selected = false,
  showAccount = true,
}: {
  data: MockData;
  item: FeedItem;
  /** When set, amounts are shown as they hit this account. */
  accountId?: string;
  href?: string;
  /** Row is a button (opens the edit dialog). */
  onSelect?: () => void;
  selected?: boolean;
  showAccount?: boolean;
}) {
  const f = useFormat();
  const { baseCurrency } = usePrefs();
  const isFuture = new Date(item.date) > new Date();
  const accName = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? "";

  let color = TRANSFER_COLOR;
  let icon = ArrowLeftRight;
  let title: string;
  const meta: string[] = [f.time(item.date)];
  let amount: React.ReactNode;
  let note: React.ReactNode = null;

  if (item.type === "tx") {
    const cat = data.categories.find((c) => c.id === item.tx.categoryId);
    color = cat?.color ?? TRANSFER_COLOR;
    icon = iconByName(cat?.icon);
    title = item.tx.name;
    if (showAccount && !accountId) meta.push(accName(item.tx.accountId));
    if (cat) meta.push(cat.name);
    const s = signedAmount(data, item, baseCurrency, accountId ?? item.tx.accountId);
    amount = <Money amount={s.amount} currency={s.currency} sign="always" tone="auto" className="font-semibold text-sm" />;
  } else {
    const tr = item.tr;
    const from = data.accounts.find((a) => a.id === tr.fromAccountId)!;
    const to = data.accounts.find((a) => a.id === tr.toAccountId)!;
    title = `${from.name} → ${to.name}`;
    meta.push("Transfer");
    if (from.currency !== to.currency) {
      const market = convert(tr.amountFrom, from.currency, to.currency);
      const pct = ((tr.amountTo - market) / market) * 100;
      note = (
        <span className={cn("text-xs", pct < -0.05 ? "text-warning-foreground" : "text-muted-foreground")}>
          {pct < -0.05 ? `${Math.abs(pct).toFixed(1)}% below market` : "at market rate"}
        </span>
      );
    }
    if (accountId) {
      const s = signedAmount(data, item, baseCurrency, accountId);
      amount = <Money amount={s.amount} currency={s.currency} sign="always" tone="auto" className="font-semibold text-sm" />;
    } else {
      amount = (
        <span className="flex flex-col items-end">
          <Money amount={tr.amountFrom} currency={from.currency} sign="none" className="font-semibold text-sm" />
          {from.currency !== to.currency && <Money amount={tr.amountTo} currency={to.currency} sign="none" tone="muted" className="text-xs" />}
        </span>
      );
    }
  }

  const body = (
    <>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: `linear-gradient(to bottom, ${color}, color-mix(in srgb, ${color} 50%, transparent))` }} />
      <IconTile icon={icon} color={color} className="ms-2" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{title}</span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
          {isFuture && <Clock className="size-3 shrink-0" aria-label="Pending" />}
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
    <Link href={href} className={cls} aria-current={selected ? "true" : undefined} scroll={false}>
      {body}
    </Link>
  ) : onSelect ? (
    <button type="button" onClick={onSelect} className={cn(cls, "w-full text-left")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
