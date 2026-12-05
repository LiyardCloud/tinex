"use client";

import Link from "next/link";
import { AlertTriangle, CalendarClock, Check, ChevronRight, CircleAlert, type LucideIcon, PiggyBank, Plus, Upload, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAddDialog } from "@/components/tinex/add-dialog";
import { AccountRow } from "@/components/tinex/account-card";
import { BalanceHero } from "@/components/tinex/balance-hero";
import { BudgetRing } from "@/components/tinex/budget-ring";
import { CategoryBreakdownRow } from "@/components/tinex/category-row";
import { TrendChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { UpcomingRow } from "@/components/tinex/upcoming-row";
import { NAV_ITEMS } from "@/components/shell/nav-items";
import { activeAccounts, balancesBase, budgetProgress, runway, categoryBreakdown, endOfMonth, isLiquid, monthlySeries, periodTotals, upcoming, upcomingTotals } from "@/lib/finance";
import { accountBalance } from "@/lib/mock/store";
import type { Currency, MockData } from "@/lib/mock/types";
import { periodOf } from "@/lib/period";
import { cn } from "@/lib/utils";
import { WidgetCard } from "./widget-card";

/** Everything the widgets read, computed once per render of the dashboard. */
export interface DashCtx {
  data: MockData;
  base: Currency;
  bal: { total: number; liquid: number };
  month: { income: number; expense: number };
  upMonth: { income: number; expense: number };
  budgets: ReturnType<typeof budgetProgress>;
  /** Months the cards and cash last at the last 3 months' average spend. */
  runwayMonths: number;
}

export type Breakpoint = "mobile" | "desktop";

export function buildCtx(data: MockData, base: Currency): DashCtx {
  const month = periodOf("month");
  return {
    data,
    base,
    bal: balancesBase(data, base),
    month: periodTotals(data, month, base),
    upMonth: upcomingTotals(upcoming(data, endOfMonth()), base),
    budgets: budgetProgress(data).sort((a, b) => b.ratio - a.ratio),
    runwayMonths: runway(data, base, "liquid").months,
  };
}

/* ---------- Hero ---------- */

/**
 * The prod balance card (tint + glow, Available, "Total balance" line, income / spent with
 * upcoming) on both breakpoints. I2: the I1 redraws looked worse than prod; I3: on desktop the
 * green card won over the neutral strip / cards, placed in the main column (D3b).
 */
/** Runway hides when there is no spend to measure (new user): "∞ months" would be a false promise. */
export function HeroWidget({ ctx, runway = true }: { ctx: DashCtx; runway?: boolean }) {
  const { bal, month } = ctx;
  const months = runway && Number.isFinite(ctx.runwayMonths) ? ctx.runwayMonths : undefined;
  return <BalanceHero liquid={bal.liquid} total={bal.total} income={month.income} expense={month.expense} runwayMonths={months} />;
}

/* ---------- Attention ---------- */

interface Alert {
  id: string;
  icon: LucideIcon;
  tone: string;
  title: string;
  detail: React.ReactNode;
  href: string;
}

function collectAlerts(ctx: DashCtx): Alert[] {
  const { data, base, bal, upMonth } = ctx;
  const out: Alert[] = [];
  for (const a of data.accounts) {
    const b = accountBalance(data, a);
    if (isLiquid(a) && b < 0)
      out.push({ id: `neg-${a.id}`, icon: Wallet, tone: "var(--expense)", title: `${a.name} is below zero`, detail: <Money amount={b} currency={a.currency} />, href: "/accounts" });
  }
  for (const b of ctx.budgets) {
    if (b.ratio >= 1)
      out.push({ id: `over-${b.budget.id}`, icon: AlertTriangle, tone: "var(--expense)", title: `${b.category.name} budget is over`, detail: <><Money amount={b.spent - b.budget.limit} currency={b.budget.currency} /> above the limit</>, href: "/budgets" });
    else if (b.ratio >= 0.8)
      out.push({ id: `near-${b.budget.id}`, icon: CircleAlert, tone: "var(--warning)", title: `${b.category.name} budget ${Math.round(b.ratio * 100)}% used`, detail: <><Money amount={b.budget.limit - b.spent} currency={b.budget.currency} /> left</>, href: "/budgets" });
  }
  const week = new Date();
  week.setDate(week.getDate() + 7);
  const soon = upcoming(data, week).filter((u) => u.kind === "expense");
  if (soon.length) {
    const sum = upcomingTotals(soon, base).expense;
    out.push({ id: "soon", icon: CalendarClock, tone: "var(--primary)", title: `${soon.length} payment${soon.length > 1 ? "s" : ""} in the next 7 days`, detail: <><Money amount={-sum} /> · {soon.slice(0, 2).map((s) => s.name).join(", ")}</>, href: "/scheduled" });
  }
  if (bal.liquid - upMonth.expense < 0)
    out.push({ id: "short", icon: AlertTriangle, tone: "var(--expense)", title: "Not enough to cover this month", detail: <>scheduled <Money amount={upMonth.expense} /> vs <Money amount={bal.liquid} /> available</>, href: "/scheduled" });
  return out;
}

export function AttentionWidget({ ctx, limit = 4 }: { ctx: DashCtx; limit?: number }) {
  const alerts = collectAlerts(ctx).slice(0, limit);
  return (
    <WidgetCard title="Needs attention" list>
      {alerts.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">All good — nothing needs your attention.</p>
      ) : (
        alerts.map((a) => (
            <Link key={a.id} href={a.href} className="flex items-center gap-3 px-3 py-2.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
              <IconTile icon={a.icon} color={a.tone} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-sm">{a.title}</span>
                <span className="block truncate text-muted-foreground text-xs">{a.detail}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          ))
      )}
    </WidgetCard>
  );
}

/* ---------- Budgets ---------- */

/** The budgets closest to their limit. Rings. */
export function BudgetsWidget({ ctx, count = 3 }: { ctx: DashCtx; count?: number }) {
  const top = ctx.budgets.slice(0, count);
  return (
    <WidgetCard title="Budgets" href="/budgets" variant="subtle" className="flex justify-around gap-1 px-2 py-3">
      {top.map((b) => (
        <BudgetRing key={b.budget.id} category={b.category} spent={b.spent} limit={b.budget.limit} currency={b.budget.currency} />
      ))}
    </WidgetCard>
  );
}

/* ---------- Quick links ---------- */

const QUICK = ["/accounts", "/budgets", "/scheduled", "/categories", "/wishlists", "/import"];

/** Shortcuts to the pages that live under "More" on phones. Icon + name only (I2: hints on some tiles but not others looked uneven). */
export function QuickLinksWidget() {
  const items = NAV_ITEMS.filter((i) => QUICK.includes(i.href)).sort((a, b) => QUICK.indexOf(a.href) - QUICK.indexOf(b.href));
  return (
    <WidgetCard title="Go to" bare className="grid grid-cols-3 gap-2 p-2">
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            className="flex flex-col items-start gap-2 rounded-xl border border-surface-border bg-surface p-3 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring"
          >
            <i.icon className="size-5 text-primary" />
            <span className="block w-full truncate font-medium text-sm">{i.label}</span>
          </Link>
        ))}
    </WidgetCard>
  );
}

/* ---------- Desktop extras ---------- */

export function AccountsWidget({ ctx }: { ctx: DashCtx }) {
  return (
    <WidgetCard title="Accounts" href="/accounts" list>
      {activeAccounts(ctx.data).map((a) => (
        <AccountRow key={a.id} account={a} balance={accountBalance(ctx.data, a)} />
      ))}
    </WidgetCard>
  );
}

export function UpcomingWidget({ ctx, count = 4 }: { ctx: DashCtx; count?: number }) {
  const until = new Date();
  until.setDate(until.getDate() + 30);
  const items = upcoming(ctx.data, until).slice(0, count);
  return (
    <WidgetCard title="Coming up · 30 days" href="/scheduled" list>
      {items.length === 0 ? <p className="p-4 text-muted-foreground text-sm">Nothing scheduled.</p> : items.map((u) => <UpcomingRow key={u.id} data={ctx.data} item={u} />)}
    </WidgetCard>
  );
}

export function SpendingWidget({ ctx, count = 4 }: { ctx: DashCtx; count?: number }) {
  const rows = categoryBreakdown(ctx.data, periodOf("month"), ctx.base).filter((r) => r.amount > 0).slice(0, count);
  return (
    <WidgetCard title="Spending · this month" href="/analytics" list>
      {rows.map((r) => (
        <CategoryBreakdownRow key={r.category.id} row={r} />
      ))}
    </WidgetCard>
  );
}

export function TrendWidget({ ctx }: { ctx: DashCtx }) {
  return (
    <WidgetCard title="Income vs spending · 6 months" href="/analytics" className="p-3">
      <TrendChart months={monthlySeries(ctx.data, ctx.base)} />
    </WidgetCard>
  );
}

export function SavingsWidget({ ctx }: { ctx: DashCtx }) {
  const saved = activeAccounts(ctx.data).filter((a) => !isLiquid(a));
  return (
    <WidgetCard title="Savings & investments" href="/accounts" variant="subtle" className="flex items-center gap-3 p-4">
        <IconTile icon={PiggyBank} color="var(--saving)" size="lg" />
        <div className="min-w-0 flex-1">
          <Money amount={ctx.bal.total - ctx.bal.liquid} whole className="block font-bold text-xl" />
          <p className="truncate text-muted-foreground text-xs">{saved.map((a) => a.name).join(" · ")}</p>
        </div>
    </WidgetCard>
  );
}

/* ---------- Get started (empty states) ---------- */

/** Where the user is: no accounts yet, accounts but nothing recorded, or a normal dashboard. */
export type DashStage = "noAccounts" | "noTransactions" | "full";

export function dashStage(data: MockData): DashStage {
  if (data.accounts.length === 0) return "noAccounts";
  if (data.transactions.length === 0 && data.transfers.length === 0) return "noTransactions";
  return "full";
}

/**
 * Empty dashboard: three steps instead of zero-filled widgets (prod showed a blank "No accounts"
 * card and $0.00 everywhere). The first open step has the button; done steps are ticked.
 */
export function GetStartedWidget({ ctx }: { ctx: DashCtx }) {
  const { open } = useAddDialog();
  const stage = dashStage(ctx.data);
  const steps: { id: string; title: string; detail: string; done: boolean; optional?: boolean; action: React.ReactNode }[] = [
    {
      id: "account",
      title: "Add an account",
      detail: "A card, cash or savings — with the balance it has today.",
      done: stage !== "noAccounts",
      action: <Button size="sm" render={<Link href="/accounts" />}><Plus />Add account</Button>,
    },
    {
      id: "tx",
      title: "Record your first transaction",
      detail: "Or import a bank statement to fill in the past months.",
      done: stage === "full",
      action: (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => open()}><Plus />Add transaction</Button>
          <Button size="sm" variant="outline" render={<Link href="/import" />}><Upload />Import statement</Button>
        </div>
      ),
    },
    {
      id: "budget",
      title: "Set a budget",
      detail: "A monthly limit for a category you want to watch.",
      done: ctx.data.budgets.length > 0,
      optional: true,
      action: null,
    },
  ];
  // Optional steps never get the button: the list is "done" without them.
  const current = steps.findIndex((s) => !s.done && !s.optional);
  return (
    <WidgetCard title="Get started" list>
      {steps.map((s, i) => {
        const active = i === current;
        return (
          <div key={s.id} className="flex gap-3 px-4 py-3.5">
            <span
              className={cn(
                "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border font-semibold text-xs",
                s.done ? "border-primary bg-primary text-primary-foreground" : active ? "border-primary text-primary" : "border-surface-border text-muted-foreground",
                s.optional && !s.done && "border-dashed",
              )}
            >
              {s.done ? <Check className="size-3.5" /> : s.optional ? null : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("flex items-center gap-2 font-medium text-sm", s.done && "text-muted-foreground line-through")}>
                {s.title}
                {s.optional && !s.done && <span className="rounded-full bg-muted px-1.5 py-px font-normal text-[10px] text-muted-foreground">Optional</span>}
              </p>
              {!s.done && <p className="mt-0.5 text-muted-foreground text-xs">{s.detail}</p>}
              {active && s.action && <div className="mt-3">{s.action}</div>}
            </div>
          </div>
        );
      })}
    </WidgetCard>
  );
}
