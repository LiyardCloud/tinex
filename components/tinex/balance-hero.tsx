"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
import { IconTile } from "./icon-tile";
import { Money } from "./money";
import { Panel } from "./panel";

/** One income/spent figure with its icon and an optional "+ upcoming" line. Used in the hero and in analytics. */
export function StatFigure({
  kind,
  label,
  amount,
  upcoming,
}: {
  kind: "income" | "expense";
  label: string;
  amount: number;
  upcoming?: number;
}) {
  const income = kind === "income";
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <IconTile icon={income ? TrendingUp : TrendingDown} color={income ? "var(--income)" : "var(--expense)"} size="sm" />
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs">{label}</p>
        <Money amount={income || !amount ? amount : -amount} tone={income ? "income" : "expense"} className="block font-semibold text-sm leading-tight" />
        {upcoming ? (
          <p className="text-[11px] text-muted-foreground leading-tight">
            <Money amount={income ? upcoming : -upcoming} sign="always" /> upcoming
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Prod balance card: tinted panel with a glow orb. No "upcoming" lines under income / spent (I5). The big number is what you can spend
 * (cards + cash); total including savings sits under it. No currency tag (I3: the amount already shows it).
 */
export function BalanceHero({
  available,
  total,
  income,
  expense,
  runwayMonths,
}: {
  /** Money free to spend (TNX-136): cash and cards minus planned spending and confirmed wishes. */
  available: number;
  total: number;
  income: number;
  expense: number;
  /** Months the available money lasts at the recent spend, no income assumed (I4). */
  runwayMonths?: number;
}) {
  const main = available;
  const positive = main >= 0;
  return (
    <Panel variant="tint" glow tint={positive ? "var(--primary)" : "var(--destructive)"} className="p-4 md:p-5">
      {/* Runway's top lines up with the "Available balance" label (I6). */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-muted-foreground text-xs uppercase tracking-widest">
            Available balance
          </p>
          <Money amount={main} tone={positive ? "none" : "expense"} className="mt-1 block font-bold text-4xl tracking-tight md:text-5xl" />
        </div>
        {runwayMonths !== undefined && <Runway months={runwayMonths} />}
      </div>
      <p className="mt-1.5 text-muted-foreground text-xs">
        Total balance: <Money amount={total} />
      </p>
      <div className="mt-4 flex gap-3">
        <StatFigure kind="income" label="Income this month" amount={income} />
        <div className="w-px self-stretch bg-divider" />
        <StatFigure kind="expense" label="Spent this month" amount={expense} />
      </div>
    </Panel>
  );
}

/** "How long the money lasts": one number, top right of the hero. Full breakdown lives in Analytics. */
function Runway({ months }: { months: number }) {
  const value = !Number.isFinite(months) ? "∞" : months >= 24 ? `${Math.floor(months / 12)}` : months.toFixed(1);
  const unit = Number.isFinite(months) && months >= 24 ? "years" : "months";
  return (
    <div className="shrink-0 text-right">
      <p className="font-medium text-muted-foreground text-xs uppercase tracking-widest">Runway</p>
      {/* Grey, not white: secondary to the balance (I6). */}
      <p className="mt-1 font-bold text-2xl text-muted-foreground tabular-nums leading-none tracking-tight md:text-3xl">{value}</p>
      <p className="mt-0.5 text-muted-foreground text-xs">{unit}</p>
    </div>
  );
}
