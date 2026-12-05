"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarX, Pencil, Tags } from "lucide-react";
import { CategoryTrendChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { PeriodSwitcher, usePeriodFromUrl } from "@/components/tinex/period-switcher";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import type { Category, Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { iconByName } from "@/lib/icons";
import { isCurrentPeriod, periodNoun } from "@/lib/period";
import { cn } from "@/lib/utils";
import { BudgetBar, BudgetStatusText, statusColor } from "@/modules/budgets";
import { CategoryDialog } from "@/modules/categories";
import { type BudgetState, budgetProgress, buildFeed, categoryPeriodStats, type FinanceData } from "@/modules/finance";
import { DayList } from "@/modules/transactions";

/**
 * One category over a period (C1 / T1; opened from Categories, the Transactions rail, Analytics, a budget).
 * Prod: chart fixed to the last 16 weeks, a text «Spending insights» block, the budget, then a list with
 * All / Income / Expense tabs that made no sense inside one category. Here: the period switcher drives everything;
 * figures instead of the insights text; a line chart with a gradient, last point = the selected period; no tabs.
 * `?unit=week|month|quarter|year&ago=N` or `?unit=custom&from=&to=` opens a period (links from other screens),
 * `?from=categories` sends Back to Categories. Desktop: chart + list left, figures + budget right.
 */
export default function CategoryPage() {
  const { data, base, error, retry } = useFinanceData();
  const { id } = useParams<{ id: string }>();
  const category = data?.categories.find((c) => c.id === id);
  const back = useBackLink();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? (
        <LoadError onRetry={retry} />
      ) : !data ? (
        <ScreenSkeleton rows={4} />
      ) : category ? (
        <CategoryView data={data} base={base} category={category} back={back} />
      ) : (
        <EmptyState
          icon={Tags}
          title="Category not found"
          description="It may have been deleted or merged into another one."
          className="py-16"
          action={
            <Button size="sm" variant="outline" render={<Link href="/categories" />}>
              Back to categories
            </Button>
          }
        />
      )}
    </div>
  );
}

/** Where Back goes: the screen named by `?from=`; Analytics otherwise (where the old page went back to). */
const BACK: Record<string, { href: string; label: string }> = {
  categories: { href: "/categories", label: "Back to categories" },
  transactions: { href: "/transactions", label: "Back to transactions" },
  analytics: { href: "/analytics", label: "Back to analytics" },
};

function useBackLink() {
  const [back, setBack] = useState(BACK.analytics);
  useEffect(() => {
    const from = new URLSearchParams(window.location.search).get("from");
    if (from && BACK[from]) setBack(BACK[from]);
  }, []);
  return back;
}

function CategoryView({ data, base, category, back }: { data: FinanceData; base: Currency; category: Category; back: { href: string; label: string } }) {
  const [period, setPeriod] = usePeriodFromUrl();
  const [editing, setEditing] = useState(false);
  const expense = category.type === "expense";
  const system = data.transferCategoryIds.has(category.id);
  const unit = periodNoun(period);

  const feed = useMemo(() => buildFeed(data, { categoryId: category.id, period }), [data, category.id, period]);
  // Card figures and the chart come from one calculation: the card sum is the chart's last point.
  const stats = useMemo(() => categoryPeriodStats(data, category, period, base), [data, category, period, base]);
  const budget = useMemo(() => budgetProgress(data).find((b) => b.budget.categoryId === category.id), [data, category.id]);

  const figures = (
    <Figures
      amount={stats.amount}
      delta={stats.delta}
      average={stats.average}
      count={stats.count}
      expense={expense}
      unit={unit}
      base={base}
      current={isCurrentPeriod(period)}
    />
  );
  const budgetCard = budget && <BudgetCard b={budget} />;

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label={back.label} render={<Link href={back.href} />}>
          <ArrowLeft />
        </Button>
        <IconTile icon={iconByName(category.icon)} color={category.color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">{category.name}</h1>
          <p className="text-muted-foreground text-xs">{expense ? "Expense" : "Income"} category</p>
        </div>
        {!system && (
          <Button variant="outline" size="icon" aria-label="Edit category" onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
        )}
      </header>

      <PeriodSwitcher value={period} onChange={setPeriod} className="mb-5" fullOnMobile custom />

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="md:hidden">{figures}</div>
          <WidgetCard title={`Last 12 ${unit}s`} className="p-3">
            <CategoryTrendChart points={stats.series} color={category.color} name={expense ? "Spent" : "Received"} />
          </WidgetCard>
          {budgetCard && <div className="md:hidden">{budgetCard}</div>}
          {feed.length === 0 ? (
            <EmptyState icon={CalendarX} title={`No ${category.name.toLowerCase()} in this ${unit}`} description="Pick another period with the arrows above." />
          ) : (
            <DayList data={data} feed={feed} base={base} />
          )}
        </div>
        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {figures}
          {budgetCard}
        </aside>
      </div>

      {!system && <CategoryDialog open={editing} onOpenChange={setEditing} data={data} category={category} />}
    </>
  );
}

function Figures({
  amount,
  delta,
  average,
  count,
  expense,
  unit,
  base,
  current,
}: {
  amount: number;
  delta: number | null;
  average: number;
  count: number;
  expense: boolean;
  unit: string;
  base: Currency;
  current: boolean;
}) {
  // For spending, more is bad (red); for income, more is good.
  const bad = delta !== null && (expense ? delta > 0 : delta < 0);
  const shown = delta === null ? null : Math.round(delta);
  return (
    <WidgetCard title={current ? `This ${unit}` : `Selected ${unit}`} className="flex flex-col gap-3 p-4">
      <div>
        <Money amount={expense ? -amount : amount} currency={base} tone={!amount ? "none" : expense ? "expense" : "income"} className="block font-bold text-3xl tracking-tight" />
        <p className="mt-1 text-muted-foreground text-xs">
          {shown === null ? (
            `nothing in the previous ${unit}`
          ) : shown === 0 ? (
            `same as the previous ${unit}`
          ) : (
            <span className={cn(bad ? "text-expense" : "text-income")}>
              {shown > 0 ? "▲" : "▼"} {Math.abs(shown)}% vs previous {unit}
            </span>
          )}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Average per {unit}</p>
          <Money amount={average} currency={base} whole className="block font-semibold text-sm" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Transactions</p>
          <p className="font-semibold text-sm tabular-nums">{count}</p>
        </div>
      </div>
    </WidgetCard>
  );
}

function BudgetCard({ b }: { b: BudgetState }) {
  return (
    <WidgetCard title={`Budget · this ${b.budget.period}`} href={`/budgets/${b.budget.id}`} className="flex flex-col gap-2 p-4">
      <div className="flex items-baseline justify-between text-sm">
        <span>
          <Money amount={b.spent} currency={b.budget.currency} className="font-semibold" /> <span className="text-muted-foreground">of</span>{" "}
          <Money amount={b.budget.limit} currency={b.budget.currency} whole />
        </span>
        <span className={cn("text-xs tabular-nums", b.status === "over" ? "text-expense" : "text-muted-foreground")}>{Math.round(b.ratio * 100)}%</span>
      </div>
      <BudgetBar ratio={b.ratio} pace={b.pace} color={statusColor(b.status, b.category?.color ?? "var(--primary)")} />
      <BudgetStatusText s={b} className="text-xs" />
    </WidgetCard>
  );
}
