"use client";

import { accountColor, accountIcon, iconByName } from "@/lib/icons";
import { accountBalance } from "@/lib/mock/store";
import type { Account, Category, Currency, MockData } from "@/lib/mock/types";
import { useLab } from "@/lib/lab";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";
import { Money } from "./money";

/** Accounts as small cards with balance (replaces prod AccountSelect dropdown). Radio semantics. */
export function AccountPicker({
  data,
  value,
  onChange,
  exclude,
  label = "Account",
}: {
  data: MockData;
  value: string;
  onChange: (id: string) => void;
  exclude?: string;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 -my-1 flex gap-2 overflow-x-auto px-1 py-1 scrollbar-hide [mask-image:linear-gradient(to_right,black_80%,transparent)] md:m-0 md:[mask-image:none] md:grid md:grid-cols-3 md:overflow-visible md:p-0">
      {data.accounts
        .filter((a) => a.id !== exclude && !a.archived)
        .map((a) => {
          const on = a.id === value;
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(a.id)}
              className={cn(
                "flex w-[132px] shrink-0 flex-col items-start gap-2 rounded-xl border p-2.5 text-left md:w-auto outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                on ? "border-primary/60 bg-primary/10" : "border-surface-border bg-surface hover:bg-surface-hover",
              )}
            >
              <IconTile icon={accountIcon(a)} color={accountColor(a)} size="sm" />
              <span className="w-full min-w-0">
                <span className="block truncate font-medium text-xs">{a.name}</span>
                <Money amount={accountBalance(data, a)} currency={a.currency} tone="muted" className="block truncate text-[11px]" />
              </span>
            </button>
          );
        })}
    </div>
  );
}

const CAT_STYLES = ["card", "plain"] as const;

/**
 * Category grid. Only categories of the chosen kind; system transfer categories never appear (TNX-43).
 * card: each category is a bordered card like the account cards (I4); plain: icon + name only. `?cat=card|plain`.
 */
export function CategoryPicker({
  categories,
  value,
  onChange,
  label = "Category",
}: {
  /** Anything with an icon and a colour: categories, wishlists (W1 rev2). */
  categories: Pick<Category, "id" | "name" | "icon" | "color">[];
  value: string | null;
  onChange: (id: string) => void;
  label?: string;
}) {
  const style = useLab("cat", CAT_STYLES, "card");
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-2 sm:grid-cols-5">
      {categories.map((c) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c.id)}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-xl border p-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              style === "card" && "py-2.5",
              on ? "border-primary/60 bg-primary/10" : style === "card" ? "border-surface-border bg-surface hover:bg-surface-hover" : "border-transparent hover:bg-surface-hover",
            )}
          >
            <IconTile icon={iconByName(c.icon)} color={c.color} />
            <span className="w-full truncate text-center text-[11px]">{c.name}</span>
          </button>
        );
      })}
    </div>
  );
}

const SYMBOL: Record<Currency, string> = { UAH: "₴", USD: "$", EUR: "€" };

/** Big centered amount. Accepts "," or "." as decimal separator. */
export function AmountInput({
  value,
  onChange,
  currency,
  tone,
  label = "Amount",
  autoFocus,
  size = "lg",
  placeholder = "0",
  signed = false,
}: {
  /** Allow a leading minus (account balance: a credit card is below zero). */
  signed?: boolean;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
  currency: Currency;
  tone?: "income" | "expense";
  label?: string;
  autoFocus?: boolean;
  size?: "lg" | "md";
}) {
  return (
    <label className={cn("flex flex-col items-center gap-1", size === "lg" && "rounded-xl border border-surface-border bg-surface px-3 py-4")}>
      {label && <span className="text-muted-foreground text-xs">{label}</span>}
      <span className={cn("flex items-baseline justify-center gap-1 font-bold tracking-tight", size === "lg" ? "text-4xl" : "text-2xl", tone === "income" && "text-income", tone === "expense" && "text-expense")}>
        <span aria-hidden className="text-muted-foreground">
          {tone === "expense" ? "−" : tone === "income" ? "+" : ""}
          {SYMBOL[currency]}
        </span>
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            const raw = e.target.value;
            const digits = raw.replace(/[^\d.,]/g, "");
            onChange(signed && /^\s*[-−]/.test(raw) ? `-${digits}` : digits);
          }}
          className="field-sizing-content min-w-[2ch] max-w-[10ch] bg-transparent text-center tabular-nums outline-none placeholder:text-muted-foreground/40"
        />
      </span>
    </label>
  );
}

export const parseAmount = (s: string) => {
  const n = Number.parseFloat(s.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

export function accountById(data: MockData, id: string): Account {
  return data.accounts.find((a) => a.id === id) ?? data.accounts[0];
}
