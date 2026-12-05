"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Pencil, Receipt, Target } from "lucide-react";
import { BudgetHistoryChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { Panel } from "@/components/tinex/panel";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { iconByName } from "@/lib/icons";
import { periodLabel } from "@/lib/period";
import { BUDGET_PERIOD_LABEL, BudgetBar, BudgetDialog, BudgetStatusText, isShown, type ShownBudget, statusColor } from "@/modules/budgets";
import { budgetHistory, budgetState, buildFeed, type FinanceData, round2 } from "@/modules/finance";
import { DayList } from "@/modules/transactions";

/**
 * One budget (B1 decision 01.12: history on its own page, like the category page). New in v2: prod has no budget page.
 * This month / week with the today mark, then the past months / weeks against the limit
 * (kept N of M, average), then what was spent in the current window.
 * Desktop: hero + list left; history and the category link in the rail.
 */
export default function BudgetPage() {
  const { data, base, error, retry } = useFinanceData();
  const { id } = useParams<{ id: string }>();
  const budget = data?.budgets.find((b) => b.id === id);
  const s = useMemo(() => (data && budget ? budgetState(data, budget) : null), [data, budget]);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? (
        <LoadError onRetry={retry} />
      ) : !data ? (
        <ScreenSkeleton rows={4} />
      ) : s && isShown(s) ? (
        <BudgetView data={data} base={base} s={s} />
      ) : (
        <EmptyState
          icon={Target}
          title="Budget not found"
          description="It may have been deleted."
          className="py-16"
          action={
            <Button size="sm" variant="outline" render={<Link href="/budgets" />}>
              Back to budgets
            </Button>
          }
        />
      )}
    </div>
  );
}

function BudgetView({ data, base, s }: { data: FinanceData; base: Currency; s: ShownBudget }) {
  const [editing, setEditing] = useState(false);
  const { budget, category } = s;
  const unit = budget.period;
  const window = s.window;
  const feed = useMemo(() => buildFeed(data, { kind: "expense", categoryId: budget.categoryId, period: window }), [data, budget.categoryId, window]);
  const history = useMemo(() => budgetHistory(data, budget, 12), [data, budget]);
  const past = history.filter((h) => !h.current);
  // Kept = stayed under the limit; spending exactly the limit counts as over, like the status line.
  const kept = past.filter((h) => h.spent < h.limit).length;
  const average = past.length ? round2(past.reduce((a, h) => a + h.spent, 0) / past.length) : 0;
  const units = unit === "month" ? "months" : "weeks";

  const historyCard = past.length > 0 && (
    <WidgetCard title={`Last ${history.length} ${units}`} className="flex flex-col gap-3 p-3">
      <BudgetHistoryChart points={history} limit={budget.limit} color={category.color} currency={budget.currency} height={170} />
      <div className="grid grid-cols-2 gap-3 border-divider border-t px-1 pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Kept</p>
          <p className="font-semibold text-sm tabular-nums">
            {kept} of {past.length} <span className="font-normal text-muted-foreground">{units}</span>
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Average a {unit}</p>
          <Money amount={average} currency={budget.currency} whole tone={average > budget.limit ? "expense" : "none"} className="block font-semibold text-sm" />
        </div>
      </div>
      <p className="px-1 text-muted-foreground text-xs">Dashed line: the limit. Red bars went over.</p>
    </WidgetCard>
  );

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to budgets" render={<Link href="/budgets" />}>
          <ArrowLeft />
        </Button>
        <IconTile icon={iconByName(category.icon)} color={category.color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">{category.name}</h1>
          <p className="text-muted-foreground text-xs">
            {BUDGET_PERIOD_LABEL[unit]} budget · <Money amount={budget.limit} currency={budget.currency} whole />
          </p>
        </div>
        <Button variant="outline" size="icon" aria-label="Edit budget" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      </header>

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel variant="tint" tint={category.color} className="p-4 md:p-5">
            <p className="font-medium text-muted-foreground text-xs uppercase tracking-widest">
              This {unit} · {periodLabel(window)}
            </p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <Money amount={s.spent} currency={budget.currency} tone={s.status === "over" ? "expense" : "none"} className="font-bold text-4xl tracking-tight md:text-5xl" />
              <span className="text-muted-foreground text-sm">
                of <Money amount={budget.limit} currency={budget.currency} whole />
              </span>
            </p>
            <BudgetBar ratio={s.ratio} pace={s.pace} color={statusColor(s.status, category.color)} className="mt-4" />
            <div className="mt-2 flex justify-between gap-2 text-xs">
              <BudgetStatusText s={s} />
              <span className="text-muted-foreground tabular-nums">{Math.round(s.ratio * 100)}%</span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 border-divider border-t pt-3">
              <Figure label="Left">
                <Money amount={s.left} currency={budget.currency} whole tone={s.left < 0 ? "expense" : "none"} />
              </Figure>
              <Figure label="Per day">
                <Money amount={s.perDay} currency={budget.currency} whole />
              </Figure>
              <Figure label="Days left">{s.daysLeft}</Figure>
            </div>
            {budget.currency !== base && <p className="mt-3 text-muted-foreground text-xs">Spending in other currencies is converted to {budget.currency}.</p>}
          </Panel>

          {historyCard && <div className="md:hidden">{historyCard}</div>}

          {feed.length === 0 ? (
            <EmptyState icon={Receipt} title={`Nothing spent this ${unit}`} description={`${category.name} expenses from ${periodLabel(window)} show up here.`} />
          ) : (
            <section className="flex flex-col gap-3">
              <h2 className="px-0.5 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                This {unit} · {feed.length}
              </h2>
              <DayList data={data} feed={feed} base={base} />
            </section>
          )}
        </div>

        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {historyCard}
          <WidgetCard title="Category" list>
            <Link
              href={`/transactions/category/${category.id}?unit=${unit}`}
              className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="text-muted-foreground">All {category.name} spending</span>
              <span className="font-medium">Open</span>
            </Link>
          </WidgetCard>
        </aside>
      </div>

      <BudgetDialog open={editing} onOpenChange={setEditing} data={data} base={base} budget={budget} />
    </>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="font-semibold text-sm tabular-nums">{children}</p>
    </div>
  );
}
