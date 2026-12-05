"use client";

import { useMemo, useState } from "react";
import { Plus, Target } from "lucide-react";
import { BudgetDialog } from "@/components/budgets/budget-dialog";
import { BudgetBar, BudgetRow, statusColor } from "@/components/budgets/budget-row";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import { type BudgetState, budgetProgress, budgetsSummary, categoryAverage } from "@/lib/finance";
import { iconByName } from "@/lib/icons";
import { useMockData } from "@/lib/mock/store";
import type { Currency, MockData } from "@/lib/mock/types";
import { periodLabel } from "@/lib/period";
import { usePrefs } from "@/lib/prefs";
import { dateFmt } from "@/lib/date-format";

/**
 * Budgets (B1). Prod: cards grouped "by period" or "by category" (a header toggle; with one budget per
 * category both show the same list), Spent / Target / left, edit and delete icons on every card,
 * a sheet with Daily / Weekly / Monthly / Yearly.
 * Here (decisions 01.12): Monthly and Weekly only; one summary for the month; the list worst first
 * (over → ahead of pace → near the limit); a "today" mark on every bar; each budget opens its own page
 * with the history. Edit and delete live in the dialog. Desktop: lists left, summary and
 * "Not budgeted" in the rail.
 */
export default function BudgetsPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {data ? <Budgets data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Budgets({ data }: { data: MockData }) {
  const { baseCurrency: base } = usePrefs();
  const [dialog, setDialog] = useState<{ categoryId?: string } | null>(null);
  const states = useMemo(() => budgetProgress(data), [data]);
  const monthly = states.filter((s) => s.budget.period === "month");
  const weekly = states.filter((s) => s.budget.period === "week");
  const add = (categoryId?: string) => setDialog({ categoryId });

  const summary = <SummaryCard data={data} base={base} states={states} />;
  const notBudgeted = <NotBudgetedCard data={data} base={base} onSet={add} />;

  return (
    <>
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Budgets</h1>
        {states.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => add()}>
            <Plus />
            Add budget
          </Button>
        )}
      </header>

      {states.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No budgets yet"
          description="Set a monthly or weekly limit for a category. Home warns you before you go over."
          className="py-16"
          action={
            <Button size="sm" onClick={() => add()}>
              <Plus />
              Add budget
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="md:hidden">{summary}</div>
            {monthly.length > 0 && <Group title={`Monthly · ${periodLabel(monthly[0].window)}`} states={monthly} />}
            {weekly.length > 0 && <Group title={`Weekly · ${periodLabel(weekly[0].window)}`} states={weekly} />}
            <div className="md:hidden">{notBudgeted}</div>
          </div>
          <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
            {summary}
            {notBudgeted}
          </aside>
        </div>
      )}

      <BudgetDialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)} data={data} categoryId={dialog?.categoryId} />
    </>
  );
}

function Group({ title, states }: { title: string; states: BudgetState[] }) {
  return (
    <WidgetCard title={title} action={<span className="text-muted-foreground text-xs">{states.length}</span>} list>
      {states.map((s) => (
        <BudgetRow key={s.budget.id} s={s} />
      ))}
    </WidgetCard>
  );
}

/** The month for all budgets together, in the base currency. */
function SummaryCard({ data, base, states }: { data: MockData; base: Currency; states: BudgetState[] }) {
  const sum = budgetsSummary(data, base);
  const over = states.filter((s) => s.status === "over").length;
  const ahead = states.filter((s) => s.status === "ahead").length;
  const status = sum.ratio >= 1 ? "over" : sum.ratio > sum.pace + 0.1 ? "ahead" : "ok";
  const flags = [over && `${over} over`, ahead && `${ahead} ahead of pace`].filter(Boolean).join(" · ") || "All on track";
  const hasWeekly = data.budgets.some((b) => b.period === "week");
  return (
    <WidgetCard title={`All budgets · ${dateFmt({ month: "long" }).format(sum.month.start)}`} className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">Left this month</p>
        <Money amount={sum.left} whole tone={sum.left < 0 ? "expense" : "none"} className="block font-bold text-3xl tracking-tight" />
        <p className="mt-0.5 text-muted-foreground text-xs">
          <Money amount={sum.spent} whole /> spent of <Money amount={sum.limit} whole />
        </p>
      </div>
      <BudgetBar ratio={sum.ratio} pace={sum.pace} color={statusColor(status, "var(--primary)")} />
      <div className="grid grid-cols-3 gap-3 border-divider border-t pt-3">
        <Figure label="Days left">{sum.daysLeft}</Figure>
        <Figure label="Per day">
          <Money amount={sum.perDay} whole />
        </Figure>
        <Figure label="Status" tone={over ? "text-expense" : ahead ? "text-warning" : "text-income"}>
          {flags}
        </Figure>
      </div>
      {hasWeekly && <p className="text-muted-foreground text-xs">Weekly limits counted for the days of the month. The mark on the bar is today.</p>}
    </WidgetCard>
  );
}

function Figure({ label, tone, children }: { label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={`font-semibold text-sm tabular-nums ${tone ?? ""}`}>{children}</p>
    </div>
  );
}

/** Expense categories without a budget, by their average month: where a limit would matter. */
function NotBudgetedCard({ data, base, onSet }: { data: MockData; base: Currency; onSet: (categoryId: string) => void }) {
  const rows = useMemo(() => {
    const taken = new Set(data.budgets.map((b) => b.categoryId));
    return data.categories
      .filter((c) => c.kind === "expense" && !taken.has(c.id))
      .map((c) => ({ category: c, average: categoryAverage(data, c.id, "month", base) }))
      .filter((r) => r.average > 0)
      .sort((a, b) => b.average - a.average)
      .slice(0, 5);
  }, [data, base]);
  if (rows.length === 0) return null;
  return (
    <WidgetCard title="Not budgeted · avg a month" list>
      {rows.map(({ category, average }) => (
        <div key={category.id} className="flex items-center gap-3 px-4 py-2.5">
          <IconTile icon={iconByName(category.icon)} color={category.color} size="sm" />
          <span className="min-w-0 flex-1 truncate text-sm">{category.name}</span>
          <Money amount={average} whole tone="muted" className="text-sm" />
          <Button size="xs" variant="outline" onClick={() => onSet(category.id)} aria-label={`Set a budget for ${category.name}`}>
            Set
          </Button>
        </div>
      ))}
    </WidgetCard>
  );
}
