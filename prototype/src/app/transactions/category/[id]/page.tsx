"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarX, Pencil } from "lucide-react";
import { CategoryDialog } from "@/components/categories/category-dialog";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { CategoryTrendChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { PeriodSwitcher, usePeriodFromUrl } from "@/components/tinex/period-switcher";
import { EmptyState } from "@/components/tinex/states";
import { DayList, feedTotals } from "@/components/transactions/feed";
import { Button } from "@/components/ui/button";
import { type BudgetState, budgetProgress, buildFeed } from "@/lib/finance";
import { BudgetBar, BudgetStatusText, statusColor } from "@/components/budgets/budget-row";
import { iconByName } from "@/lib/icons";
import { useLab } from "@/lib/lab";
import { useMockData } from "@/lib/mock/store";
import type { Category, Currency, MockData } from "@/lib/mock/types";
import { isCurrentPeriod, periodNoun, shiftPeriod, type PeriodKind } from "@/lib/period";
import { usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

/**
 * One category over a period (opened from the Transactions rail, Spending widget, Analytics).
 * Prod: chart "last 16 weeks" fixed to weeks, a text "Spending insights" block, the budget, then a list with
 * All / Income / Expense tabs that made no sense inside one category. Here: period switcher drives everything;
 * numbers instead of the insights text; line chart with a gradient (T1 comment), last point = selected period; the list has no tabs.
 * `?unit=week|month|quarter|year&ago=N` opens a past period, `?unit=custom&from=&to=` a custom range (links and the board).
 */
export default function CategoryPage() {
  const data = useMockData();
  const { id } = useParams<{ id: string }>();
  const category = data?.categories.find((c) => c.id === id);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {!data ? <PageSkeleton /> : category ? <CategoryView data={data} category={category} /> : <p className="text-muted-foreground text-sm">Category not found.</p>}
    </div>
  );
}

const SHORT: Record<PeriodKind, Intl.DateTimeFormatOptions> = {
  custom: { day: "numeric", month: "short" },
  week: { day: "numeric", month: "short" },
  month: { month: "short" },
  quarter: { month: "short", year: "2-digit" },
  year: { year: "numeric" },
};

const FROM = ["transactions", "categories"] as const;

function CategoryView({ data, category }: { data: MockData; category: Category }) {
  const { baseCurrency } = usePrefs();
  const [period, setPeriod] = usePeriodFromUrl();
  const [editing, setEditing] = useState(false);
  // Back goes where the page was opened from: Categories (C1) or Transactions.
  const from = useLab("from", FROM, "transactions");
  const expense = category.kind === "expense";

  const feed = useMemo(() => buildFeed(data, { categoryId: category.id, period }), [data, category.id, period]);
  const cur = useMemo(() => feedTotals(data, feed, baseCurrency), [data, feed, baseCurrency]);
  const amountOf = (t: ReturnType<typeof feedTotals>) => (expense ? t.expense : t.income);
  const prevTotals = useMemo(() => feedTotals(data, buildFeed(data, { categoryId: category.id, period: shiftPeriod(period, -1) }), baseCurrency), [data, category.id, period, baseCurrency]);

  const points = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const p = shiftPeriod(period, i - 11);
        const t = feedTotals(data, buildFeed(data, { categoryId: category.id, period: p }), baseCurrency);
        return { label: dateFmt(SHORT[p.unit]).format(p.start), value: Math.round(expense ? t.expense : t.income), current: i === 11 };
      }),
    [data, category.id, period, baseCurrency, expense],
  );
  const avg = points.slice(0, 11).reduce((s, p) => s + p.value, 0) / 11;
  const budget = budgetProgress(data).find((b) => b.category.id === category.id);

  const stats = <Stats amount={amountOf(cur)} previous={amountOf(prevTotals)} average={avg} count={feed.length} expense={expense} unit={periodNoun(period)} base={baseCurrency} current={isCurrentPeriod(period)} />;

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label={`Back to ${from}`} render={<Link href={`/${from}`} />}>
          <ArrowLeft />
        </Button>
        <IconTile icon={iconByName(category.icon)} color={category.color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">{category.name}</h1>
          <p className="text-muted-foreground text-xs">{expense ? "Expense" : "Income"} category</p>
        </div>
        <Button variant="outline" size="icon" aria-label="Edit category" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      </header>
      <CategoryDialog open={editing} onOpenChange={setEditing} data={data} category={category} />

      <PeriodSwitcher value={period} onChange={setPeriod} className="mb-5" fullOnMobile custom />

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="md:hidden">{stats}</div>
          <WidgetCard title={`Last 12 ${periodNoun(period)}s`} className="p-3">
            <CategoryTrendChart points={points} color={category.color} />
          </WidgetCard>
          {budget && <div className="md:hidden">{<BudgetCard b={budget} />}</div>}
          {feed.length === 0 ? (
            <EmptyState
              icon={CalendarX}
              title={`No ${category.name.toLowerCase()} in this ${periodNoun(period)}`}
              description="Pick another period with the arrows above."
            />
          ) : (
            <DayList data={data} feed={feed} base={baseCurrency} />
          )}
        </div>
        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {stats}
          {budget && <BudgetCard b={budget} />}
        </aside>
      </div>
    </>
  );
}

function Stats({ amount, previous, average, count, expense, unit, base, current }: { amount: number; previous: number; average: number; count: number; expense: boolean; unit: string; base: Currency; current: boolean }) {
  const delta = previous ? ((amount - previous) / previous) * 100 : null;
  // For spending, more is bad (red); for income, more is good.
  const bad = delta !== null && (expense ? delta > 0 : delta < 0);
  return (
    <WidgetCard title={current ? `This ${unit}` : `Selected ${unit}`} className="flex flex-col gap-3 p-4">
      <div>
        <Money amount={expense ? -amount : amount} currency={base} tone={!amount ? "none" : expense ? "expense" : "income"} className="block font-bold text-3xl tracking-tight" />
        <p className="mt-1 text-muted-foreground text-xs">
          {delta === null ? `nothing in the previous ${unit}` : (
            <span className={cn(bad ? "text-expense" : "text-income")}>
              {delta > 0 ? "▲" : "▼"} {Math.abs(Math.round(delta))}% vs previous {unit}
            </span>
          )}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Average per {unit}</p>
          <Money amount={average} whole className="block font-semibold text-sm" />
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
      <BudgetBar ratio={b.ratio} pace={b.pace} color={statusColor(b.status, b.category.color)} />
      <BudgetStatusText s={b} className="text-xs" />
    </WidgetCard>
  );
}
