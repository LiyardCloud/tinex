"use client";

import { CategoryIcon } from "@/components/category-icon";
import type { Account, Category, Transaction } from "@/lib/mock/types";
import { useFormat } from "@/lib/prefs";
import { cn } from "@/lib/utils";

export function TransactionRow({ tx, account, category }: { tx: Transaction; account?: Account; category?: Category }) {
  const f = useFormat();
  const signed = tx.kind === "income" ? tx.amount : -tx.amount;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <CategoryIcon category={category} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-sm">{tx.name}</div>
        <div className="truncate text-muted-foreground text-xs">
          {category?.name} · {account?.name} · {f.date(tx.date)} {f.time(tx.date)}
        </div>
      </div>
      <div className={cn("shrink-0 font-medium text-sm tabular-nums", tx.kind === "income" && "text-success-foreground")}>
        {f.money(signed, account?.currency, { sign: true })}
      </div>
    </li>
  );
}
