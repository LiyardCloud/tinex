"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { CURRENCIES } from "@/core/models";
import { accountColor, accountIcon, iconByName } from "@/lib/icons";
import { currencySymbol } from "@/lib/prefs";
import type { AccountView as Account, CategoryView as Category, Currency } from "@/lib/view-types";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";
import { Money } from "./money";

/** Accounts as small cards with balance (replaces prod AccountSelect dropdown). Radio semantics. */
export function AccountPicker({
  accounts,
  value,
  onChange,
  exclude,
  label = "Account",
}: {
  /** `balance` is the display balance (current, without future-dated entries). */
  accounts: Account[];
  value: string;
  onChange: (id: string) => void;
  exclude?: string;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 -my-1 flex gap-2 overflow-x-auto px-1 py-1 scrollbar-hide [mask-image:linear-gradient(to_right,black_80%,transparent)] md:m-0 md:[mask-image:none] md:grid md:grid-cols-3 md:overflow-visible md:p-0">
      {accounts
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
                <Money amount={a.balance} currency={a.currency} tone="muted" className="block truncate text-[11px]" />
              </span>
            </button>
          );
        })}
    </div>
  );
}

/** Icon + label cards with radio semantics (account type): same card look as the account and category pickers. */
export function OptionCards<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { id: T; label: string; icon: LucideIcon }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid grid-cols-3 gap-2 sm:grid-cols-5", className)}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              on ? "border-primary/60 bg-primary/10" : "border-surface-border bg-surface hover:bg-surface-hover",
            )}
          >
            <IconTile icon={o.icon} color={on ? "var(--primary)" : "var(--muted-foreground)"} size="sm" />
            <span className="w-full truncate font-medium text-xs">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Category grid. Only categories of the chosen kind; system transfer categories never appear (TNX-43).
 * Each category is a bordered card like the account cards (I4).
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
              "py-2.5",
              on ? "border-primary/60 bg-primary/10" : "border-surface-border bg-surface hover:bg-surface-hover",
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
          {currencySymbol(currency)}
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

export function accountById<A extends { id: string }>(accounts: A[], id: string): A {
  return accounts.find((a) => a.id === id) ?? accounts[0];
}

/** The currencies offered first, as buttons; the rest go under More. */
export const MAIN_CURRENCIES: Currency[] = ["UAH", "USD", "EUR"];

/** Currency: UAH / USD / EUR as segments, the rest under «More» (account dialog, Settings base currency). */
export function CurrencyPicker({ value, onChange, label = "Currency" }: { value: Currency; onChange: (c: Currency) => void; label?: string }) {
  const others = CURRENCIES.map((c) => c.value).filter((c) => !MAIN_CURRENCIES.includes(c));
  const other = !MAIN_CURRENCIES.includes(value);
  return (
    <SegmentedControl className="w-full" aria-label={label}>
      {MAIN_CURRENCIES.map((c) => (
        <SegmentedControlItem key={c} className="flex-1" data-checked={value === c ? "" : undefined} aria-pressed={value === c} onClick={() => onChange(c)}>
          {c}
        </SegmentedControlItem>
      ))}
      <Menu>
        <MenuTrigger render={<SegmentedControlItem className="flex-1" data-checked={other ? "" : undefined} aria-pressed={other} />} aria-label="Other currency">
          {other ? value : "More"}
          <ChevronDown className="size-3.5 opacity-60" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuRadioGroup value={value} onValueChange={(c) => onChange(c as Currency)}>
            {others.map((c) => (
              <MenuRadioItem key={c} value={c}>
                {c}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </SegmentedControl>
  );
}
