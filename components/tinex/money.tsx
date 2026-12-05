"use client";

import { cn } from "@/lib/utils";
import { useFormat } from "@/lib/prefs";
import type { Currency } from "@/lib/view-types";

export type MoneyTone = "auto" | "income" | "expense" | "muted" | "none";

/**
 * The only way to show an amount. Sign is always written (+ / −), never color-only.
 * tone="auto": positive = income color, negative = expense color.
 */
export function Money({
  amount,
  currency,
  sign = "auto",
  tone = "none",
  whole = false,
  className,
}: {
  amount: number;
  currency?: Currency;
  /** "auto": − only. "always": + and −. "none": absolute value. */
  sign?: "auto" | "always" | "none";
  tone?: MoneyTone;
  /** No decimals — only for big display numbers. */
  whole?: boolean;
  className?: string;
}) {
  const f = useFormat();
  // −0 (e.g. "spent" of nothing negated) would print as "−0,00".
  const value = amount === 0 ? 0 : sign === "none" ? Math.abs(amount) : amount;
  const text = f.money(value, currency, { sign: sign === "always", whole }).replace("-", "−");
  const resolved = tone === "auto" ? (amount > 0 ? "income" : amount < 0 ? "expense" : "none") : tone;
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        resolved === "income" && "text-income",
        resolved === "expense" && "text-expense",
        resolved === "muted" && "text-muted-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}
