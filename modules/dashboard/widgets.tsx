"use client";

import Link from "next/link";
import { AlertTriangle, BellRing, CalendarClock, Check, ChevronRight, CircleAlert, type LucideIcon, PiggyBank, Plus, Upload, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountRow } from "@/components/tinex/account-card";
import { BalanceHero } from "@/components/tinex/balance-hero";
import { BudgetRing } from "@/components/tinex/budget-ring";
import { CategoryBreakdownRow } from "@/components/tinex/category-row";
import { TrendChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { UpcomingRow } from "@/components/tinex/upcoming-row";
import { WidgetCard } from "@/components/tinex/widget-card";
import type { Currency } from "@/core/models";
import { usePendingBankNotificationsQuery } from "@/hooks/data";
import { NAV_ITEMS } from "@/lib/nav";
import { periodOf } from "@/lib/period";
import { cn } from "@/lib/utils";
import {
  accountBalance,
  activeAccounts,
  availableBalance,
  budgetProgress,
  categoryBreakdown,
  endOfMonth,
  type FinanceData,
  isLiquid,
  monthlySeries,
  periodTotals,
  runwayForecast,
  upcoming,
  type UpcomingItem,
  upcomingTotals,
} from "@/modules/finance";
import { useAddDialog } from "@/modules/transactions/add-dialog";
import { BANK_CARD_ID } from "@/modules/settings/bank-notifications-card";

/** Everything the widgets read, computed once per render of Home. */
export interface DashCtx {
  data: FinanceData;
  base: Currency;
  /** `liquid`: cash and cards; `available`: that minus the next 30 days' planned spending and confirmed wishes (TNX-136). */
  bal: { total: number; liquid: number; available: number };
  month: { income: number; expense: number };
  upMonth: { income: number; expense: number };
  /** Budgets with a category, closest to the limit first. */
  budgets: (ReturnType<typeof budgetProgress>[number] & { category: NonNullable<ReturnType<typeof budgetProgress>[number]["category"]> })[];
  /** Months the cards and cash last at the last 3 months' spend: the same number as Analytics «Current spend». */
  runwayMonths: number;
}

export type Breakpoint = "mobile" | "desktop";

export function buildCtx(data: FinanceData, base: Currency, now: Date = new Date()): DashCtx {
  const month = periodOf("month", now);
  return {
    data,
    base,
    bal: (({ total, cash, available }) => ({ total, liquid: cash, available }))(availableBalance(data, base, now)),
    month: periodTotals(data, month, base, undefined, now),
    upMonth: upcomingTotals(data, upcoming(data, endOfMonth(now), now), base),
    budgets: budgetProgress(data, now)
      .filter((b): b is DashCtx["budgets"][number] => !!b.category)
      .sort((a, b) => b.ratio - a.ratio),
    runwayMonths: runwayForecast(data, base, now).current.months,
  };
}

/** Finance item → the display shape of UpcomingRow (ISO date). */
const upcomingView = (u: UpcomingItem) => ({ ...u, date: u.date.toISOString() });

/* ---------- Hero ---------- */

/**
 * The green balance card (I3): Available (money free to spend, TNX-136), «Total balance», income / spent of the month without upcoming lines (I5).
 * Runway hides when there is no spend to measure (new user): «∞ months» would be a false promise.
 */
export function HeroWidget({ ctx, runway = true }: { ctx: DashCtx; runway?: boolean }) {
  const { bal, month } = ctx;
  const months = runway && Number.isFinite(ctx.runwayMonths) ? ctx.runwayMonths : undefined;
  return <BalanceHero available={bal.available} total={bal.total} income={month.income} expense={month.expense} runwayMonths={months} />;
}

/* ---------- Needs attention ---------- */

interface Alert {
  id: string;
  icon: LucideIcon;
  tone: string;
  title: string;
  detail: React.ReactNode;
  href: string;
}

/** `bankPending`: bank notifications waiting for an account (TNX-132), from the Tinex server. */
export function collectAlerts(ctx: DashCtx, now: Date = new Date(), bankPending = 0): Alert[] {
  const { data, base, bal, upMonth } = ctx;
  const out: Alert[] = [];
  if (bankPending > 0)
    out.push({
      id: "bank-pending",
      icon: BellRing,
      tone: "var(--primary)",
      title: `${bankPending} bank notification${bankPending > 1 ? "s" : ""} need${bankPending > 1 ? "" : "s"} an account`,
      detail: "Pick the account once: the next ones are added by themselves",
      href: `/settings#${BANK_CARD_ID}`,
    });
  for (const a of activeAccounts(data)) {
    const b = accountBalance(data, a, now);
    if (isLiquid(a) && b < 0)
      out.push({ id: `neg-${a.id}`, icon: Wallet, tone: "var(--expense)", title: `${a.name} is below zero`, detail: <Money amount={b} currency={a.currency} />, href: "/accounts" });
  }
  for (const b of ctx.budgets) {
    if (b.ratio >= 1)
      out.push({
        id: `over-${b.budget.id}`,
        icon: AlertTriangle,
        tone: "var(--expense)",
        title: `${b.category.name} budget is over`,
        detail: (
          <>
            <Money amount={b.spent - b.budget.limit} currency={b.budget.currency} /> above the limit
          </>
        ),
        href: "/budgets",
      });
    else if (b.ratio >= 0.8)
      out.push({
        id: `near-${b.budget.id}`,
        icon: CircleAlert,
        tone: "var(--warning)",
        title: `${b.category.name} budget ${Math.round(b.ratio * 100)}% used`,
        detail: (
          <>
            <Money amount={b.budget.limit - b.spent} currency={b.budget.currency} /> left
          </>
        ),
        href: "/budgets",
      });
  }
  const week = new Date(now);
  week.setDate(week.getDate() + 7);
  const soon = upcoming(data, week, now).filter((u) => u.kind === "expense");
  if (soon.length) {
    const sum = upcomingTotals(data, soon, base).expense;
    out.push({
      id: "soon",
      icon: CalendarClock,
      tone: "var(--primary)",
      title: `${soon.length} payment${soon.length > 1 ? "s" : ""} in the next 7 days`,
      detail: (
        <>
          <Money amount={-sum} currency={base} /> · {soon.slice(0, 2).map((s) => s.name).join(", ")}
        </>
      ),
      href: "/scheduled",
    });
  }
  if (bal.liquid - upMonth.expense < 0)
    out.push({
      id: "short",
      icon: AlertTriangle,
      tone: "var(--expense)",
      title: "Not enough to cover this month",
      detail: (
        <>
          scheduled <Money amount={upMonth.expense} currency={base} /> vs <Money amount={bal.liquid} currency={base} /> on cash and cards
        </>
      ),
      href: "/scheduled",
    });
  return out;
}

export function AttentionWidget({ ctx, limit = 4 }: { ctx: DashCtx; limit?: number }) {
  const bank = usePendingBankNotificationsQuery();
  const alerts = collectAlerts(ctx, new Date(), bank.data?.length ?? 0).slice(0, limit);
  return (
    <WidgetCard title="Needs attention" list>
      {alerts.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">All good — nothing needs your attention.</p>
      ) : (
        alerts.map((a) => (
          <Link
            key={a.id}
            href={a.href}
            className="flex items-center gap-3 px-3 py-2.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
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

/** The budgets closest to their limit, as rings. */
export function BudgetsWidget({ ctx, count = 3 }: { ctx: DashCtx; count?: number }) {
  const top = ctx.budgets.slice(0, count);
  return (
    <WidgetCard title="Budgets" href="/budgets" className="flex justify-around gap-1 px-2 py-3">
      {top.length === 0 ? (
        <p className="px-2 py-1 text-muted-foreground text-sm">No budgets yet.</p>
      ) : (
        top.map((b) => <BudgetRing key={b.budget.id} category={b.category} spent={b.spent} limit={b.budget.limit} currency={b.budget.currency} />)
      )}
    </WidgetCard>
  );
}

/* ---------- Go to ---------- */

const QUICK = ["/accounts", "/budgets", "/scheduled", "/categories", "/wishlists", "/import"];

/** Shortcuts to the pages that live under «More» on phones. Icon + name only (I2). */
export function QuickLinksWidget() {
  const items = NAV_ITEMS.filter((i) => QUICK.includes(i.href)).sort((a, b) => QUICK.indexOf(a.href) - QUICK.indexOf(b.href));
  return (
    <WidgetCard title="Go to" className="grid grid-cols-3 gap-2 p-2">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className="flex flex-col items-start gap-2 rounded-xl border border-surface-border bg-surface p-3 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring"
        >
          <i.icon className="size-5 text-primary" />
          <span className="block w-full truncate font-medium text-sm">{i.short ?? i.label}</span>
        </Link>
      ))}
    </WidgetCard>
  );
}

/* ---------- Desktop ---------- */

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
      {items.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">Nothing scheduled.</p>
      ) : (
        items.map((u) => <UpcomingRow key={u.id} item={upcomingView(u)} category={ctx.data.categories.find((c) => c.id === u.categoryId)} />)
      )}
    </WidgetCard>
  );
}

export function SpendingWidget({ ctx, count = 4 }: { ctx: DashCtx; count?: number }) {
  const rows = categoryBreakdown(ctx.data, periodOf("month"), ctx.base)
    .filter((r) => r.amount > 0)
    .slice(0, count);
  return (
    <WidgetCard title="Spending · this month" href="/analytics" list>
      {rows.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">No spending this month yet.</p>
      ) : (
        rows.map((r) => <CategoryBreakdownRow key={r.category.id} row={r} />)
      )}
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
    <WidgetCard title="Savings & investments" href="/accounts" className="flex items-center gap-3 p-4">
      <IconTile icon={PiggyBank} color="var(--saving)" size="lg" />
      <div className="min-w-0 flex-1">
        <Money amount={ctx.bal.total - ctx.bal.liquid} currency={ctx.base} whole className="block font-bold text-xl" />
        <p className="truncate text-muted-foreground text-xs">{saved.map((a) => a.name).join(" · ")}</p>
      </div>
    </WidgetCard>
  );
}

/* ---------- Get started (empty states) ---------- */

/** Where the user is: no accounts yet, accounts but nothing recorded, or a normal Home. */
export type DashStage = "noAccounts" | "noTransactions" | "full";

export function dashStage(data: Pick<FinanceData, "accounts" | "transactions" | "transfers">): DashStage {
  if (activeAccounts(data).length === 0) return "noAccounts";
  if (data.transactions.length === 0 && data.transfers.length === 0) return "noTransactions";
  return "full";
}

/**
 * Empty Home (01.12): three steps instead of zero-filled widgets. The first open step has the button;
 * done steps are ticked and struck through; the optional budget step never gets a button.
 */
export function GetStartedWidget({ ctx }: { ctx: DashCtx }) {
  const add = useAddDialog();
  const stage = dashStage(ctx.data);
  const steps: { id: string; title: string; detail: string; done: boolean; optional?: boolean; action: React.ReactNode }[] = [
    {
      id: "account",
      title: "Add an account",
      detail: "A card, cash or savings — with the balance it has today.",
      done: stage !== "noAccounts",
      action: (
        <Button size="sm" render={<Link href="/accounts" />}>
          <Plus />
          Add account
        </Button>
      ),
    },
    {
      id: "tx",
      title: "Record your first transaction",
      detail: "Or import a bank statement to fill in the past months.",
      done: stage === "full",
      action: (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => add.open()}>
            <Plus />
            Add transaction
          </Button>
          <Button size="sm" variant="outline" render={<Link href="/import" />}>
            <Upload />
            Import statement
          </Button>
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
  const current = steps.findIndex((s) => !s.done && !s.optional);
  return (
    <WidgetCard title="Get started" list>
      {steps.map((s, i) => {
        const active = i === current;
        return (
          <div key={s.id} className="flex gap-3 px-4 py-3.5" data-step={s.id} data-done={s.done || undefined}>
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
