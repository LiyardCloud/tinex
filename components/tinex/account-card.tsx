"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { accountColor, accountIcon, ACCOUNT_TYPE_LABEL } from "@/lib/icons";
import { useFormat } from "@/lib/prefs";
import type { AccountView } from "@/lib/view-types";

type Account = AccountView & { isDefault?: boolean };
import { IconTile } from "./icon-tile";
import { Money } from "./money";

/** Prod carousel card (140px). Savings are amber. */
export function AccountTile({ account, balance, className }: { account: Account; balance: number; className?: string }) {
  const color = accountColor(account);
  const saving = !!account.isSaving;
  return (
    <Link
      href={`/accounts/${account.id}`}
      className={cn(
        "block w-[148px] shrink-0 rounded-2xl border p-4 shadow-black/10 shadow-lg outline-none transition-all duration-200",
        "hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
        saving ? "border-saving/25 bg-saving/5 hover:bg-saving/10" : "border-surface-border bg-surface hover:border-primary/20 hover:bg-surface-hover",
        className,
      )}
    >
      <IconTile icon={accountIcon(account)} color={color} size="lg" className="mb-3" />
      <p className="mb-0.5 truncate text-muted-foreground text-xs">{account.name}</p>
      <Money amount={balance} currency={account.currency} tone={balance < 0 ? "expense" : "none"} className="block truncate font-bold text-sm tracking-tight" />
    </Link>
  );
}

/** Row in the accounts list: own currency + converted to base when different. */
export function AccountRow({ account, balance, selected = false }: { account: Account; balance: number; selected?: boolean }) {
  const { baseCurrency, toBase } = useFormat();
  return (
    <Link
      href={`/accounts/${account.id}`}
      data-account={account.id}
      aria-current={selected ? "true" : undefined}
      scroll={false}
      className={cn(
        "flex items-center gap-3 p-3 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        selected && "bg-surface-hover",
      )}
    >
      <IconTile icon={accountIcon(account)} color={accountColor(account)} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium text-sm">{account.name}</span>
          {account.isDefault && <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px font-medium text-[10px] text-primary">Default</span>}
        </span>
        <span className="text-muted-foreground text-xs">
          {ACCOUNT_TYPE_LABEL[account.type]} · {account.currency}
        </span>
      </span>
      <span className="text-right">
        <Money amount={balance} currency={account.currency} tone={balance < 0 ? "expense" : "none"} className="block font-semibold text-sm" />
        {account.currency !== baseCurrency && (
          <Money amount={toBase(balance, account.currency)} tone="muted" className="block text-xs" />
        )}
      </span>
      <ChevronRight className="size-4 text-muted-foreground lg:hidden" />
    </Link>
  );
}
