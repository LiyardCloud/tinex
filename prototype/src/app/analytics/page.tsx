"use client";

import { useMemo } from "react";
import { CalendarDays, ChartColumn, Gauge, Plus, Receipt, Target } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { useAddDialog } from "@/components/tinex/add-dialog";
import { CategoryBreakdownRow } from "@/components/tinex/category-row";
import { RunwayForecastChart, RunwayHistoryChart, SpendingChart } from "@/components/tinex/charts";
import { Money } from "@/components/tinex/money";
import { PeriodSwitcher, periodQuery, usePeriodFromUrl } from "@/components/tinex/period-switcher";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import { categoryBreakdown, type Insight, periodInsights, periodTotals, previousSpan, runwayForecast, runwayHistory, spendingSeries, transferLosses, transferPairs } from "@/lib/finance";
import { useMockData } from "@/lib/mock/store";
import type { Currency, MockData } from "@/lib/mock/types";
import { barUnit, isCurrentPeriod, periodNoun, previousLabel, type Period } from "@/lib/period";
import { iconByName } from "@/lib/icons";
import { useFormat, usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

/**
 * Analytics (AN1). Prod: preset picker, Balance Trend with an account select, income / expenses cards, net + savings rate,
 * top-5 expense categories, income sources, ignored, Transfer Gain, a transaction count, the period bar at the bottom.
 * Here (decisions 01.12): no presets — only the period switcher on top; the main chart is spending over the period
 * against the previous one (balance lives on Home and Accounts); every category with its delta, each opens its page;
 * Runway: two forecasts (current spend / within budgets) and how the number moved; FX on transfers is a card with its own page.
 * Desktop: chart and categories in the main column; summary, runway and FX in the rail.
 */
export default function AnalyticsPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Analytics</h1>
      </header>
      {data ? <Analytics data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Analytics({ data }: { data: MockData }) {
  const { baseCurrency: base } = usePrefs();
  const [period, setPeriod] = usePeriodFromUrl();
  const { open } = useAddDialog();

  if (data.transactions.length === 0) {
    return (
      <EmptyState
        icon={ChartColumn}
        title="Nothing to analyse yet"
        description="Spending, categories and runway show up after your first transactions."
        className="py-16"
        action={
          <Button size="sm" onClick={() => open()}>
            <Plus />
            Add transaction
          </Button>
        }
      />
    );
  }

  const summary = <SummaryCard data={data} period={period} base={base} />;
  const runway = <RunwayCards data={data} base={base} />;
  const fx = <FxCard data={data} period={period} base={base} />;

  return (
    <>
      <PeriodSwitcher value={period} onChange={setPeriod} className="mb-5" fullOnMobile custom />
      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="md:hidden">{summary}</div>
          <SpendingCard data={data} period={period} base={base} />
          <InsightsCard data={data} period={period} base={base} />
          <Categories data={data} period={period} base={base} kind="expense" />
          <Categories data={data} period={period} base={base} kind="income" />
          <div className="flex flex-col gap-5 md:hidden">
            {runway}
            {fx}
          </div>
        </div>
        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {summary}
          {runway}
          {fx}
        </aside>
      </div>
    </>
  );
}

/* ---------- summary ---------- */

function Delta({ now, before, good }: { now: number; before: number; good: "up" | "down" }) {
  if (!before) return <span className="text-muted-foreground">—</span>;
  const d = ((now - before) / before) * 100;
  const bad = good === "up" ? d < 0 : d > 0;
  return (
    <span className={cn(Math.round(d) === 0 ? "text-muted-foreground" : bad ? "text-expense" : "text-income")}>
      {d > 0 ? "▲" : "▼"} {Math.abs(Math.round(d))}%
    </span>
  );
}

function SummaryCard({ data, period, base }: { data: MockData; period: Period; base: Currency }) {
  const cur = periodTotals(data, period, base);
  const prev = periodTotals(data, previousSpan(period), base);
  const rate = cur.income > 0 ? Math.round((cur.net / cur.income) * 100) : null;
  return (
    <WidgetCard title={isCurrentPeriod(period) ? `This ${periodNoun(period)}` : `Selected ${periodNoun(period)}`} className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">Spent</p>
        <Money amount={-cur.expense} tone={cur.expense ? "expense" : "none"} whole className="block font-bold text-3xl tracking-tight" />
        <p className="mt-1 text-muted-foreground text-xs">
          <Delta now={cur.expense} before={prev.expense} good="down" /> {compareLabel(period)}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3 border-divider border-t pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Income</p>
          <Money amount={cur.income} tone={cur.income ? "income" : "none"} whole className="block font-semibold text-sm" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Net</p>
          <Money amount={cur.net} sign="always" tone="auto" whole className="block font-semibold text-sm" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Saved</p>
          <p className={cn("font-semibold text-sm tabular-nums", rate === null ? "text-muted-foreground" : rate < 0 ? "text-expense" : "text-income")}>{rate === null ? "—" : `${rate}%`}</p>
        </div>
      </div>
    </WidgetCard>
  );
}

/** "vs October"; for the current period "vs same days of November" (the comparison is cut at the same point). */
function compareLabel(p: Period) {
  const base = previousLabel(p);
  if (!isCurrentPeriod(p) || p.unit === "custom") return base;
  return p.unit === "week" ? "vs same days last week" : base.replace(/^vs /, "vs same days of ");
}

/* ---------- spending chart ---------- */

function SpendingCard({ data, period, base }: { data: MockData; period: Period; base: Currency }) {
  const points = useMemo(() => spendingSeries(data, period, base), [data, period, base]);
  return (
    <WidgetCard
      title={`Spending by ${barUnit(period)}`}
      action={
        <span className="flex items-center gap-3 text-muted-foreground text-xs normal-case tracking-normal">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-expense" />
            This {periodNoun(period)}
          </span>
          {points.some((p) => p.previous !== null) && (
            <span className="flex items-center gap-1.5">
              <span className="w-3 border-muted-foreground border-t border-dashed" />
              Previous
            </span>
          )}
        </span>
      }
      className="p-3"
    >
      <SpendingChart points={points} />
    </WidgetCard>
  );
}

/* ---------- insights ---------- */

/**
 * AN1 comment: a block between the chart and the categories that says what happened in the period.
 * Facts from periodInsights(), worded here; a tone only where "more / less" has an obvious good side.
 */
function InsightsCard({ data, period, base }: { data: MockData; period: Period; base: Currency }) {
  const items = useMemo(() => periodInsights(data, period, base), [data, period, base]);
  if (items.length === 0) return null;
  return (
    <WidgetCard title="Insights" list>
      {items.map((it) => (
        <InsightRow key={it.kind} it={it} period={period} />
      ))}
    </WidgetCard>
  );
}

function InsightRow({ it, period }: { it: Insight; period: Period }) {
  const f = useFormat();
  const vs = compareLabel(period);
  // Full previous period (pace, daily average) — not the "same days" span.
  const prevName = previousLabel(period).replace(/^vs /, "");
  let icon = Gauge;
  let color = "var(--muted-foreground)";
  let title: React.ReactNode;
  let detail: React.ReactNode;
  switch (it.kind) {
    case "pace": {
      const more = it.previous > 0 && it.projected > it.previous;
      color = more ? "var(--expense)" : "var(--income)";
      title = (
        <>
          On pace to spend <Money amount={-it.projected} whole className="font-semibold" /> this {periodNoun(period)}
        </>
      );
      detail = (
        <>
          <Money amount={-it.spent} whole /> so far{it.previous > 0 && <> · <Money amount={-it.previous} whole /> in {prevName}</>}
        </>
      );
      break;
    }
    case "sofar": {
      icon = CalendarDays;
      const more = it.previous > 0 && it.spent > it.previous;
      color = more ? "var(--expense)" : "var(--income)";
      title = (
        <>
          <Money amount={-it.spent} whole className="font-semibold" /> in the first {it.days === 1 ? "day" : `${it.days} days`}
        </>
      );
      detail = it.previous > 0 ? <><Money amount={-it.previous} whole /> {vs}</> : `nothing ${vs}`;
      break;
    }
    case "daily": {
      icon = CalendarDays;
      const more = it.previous > 0 && it.average > it.previous;
      color = more ? "var(--expense)" : "var(--income)";
      title = (
        <>
          <Money amount={-it.average} whole className="font-semibold" /> a day on average
        </>
      );
      detail = it.previous > 0 ? <><Money amount={-it.previous} whole /> a day in {prevName}</> : `nothing in ${prevName}`;
      break;
    }
    case "up":
    case "down": {
      icon = iconByName(it.category.icon);
      color = it.category.color;
      const diff = it.amount - it.previous;
      title = (
        <>
          {it.category.name}{" "}
          <Money amount={diff} sign="always" tone={it.kind === "up" ? "expense" : "income"} whole className="font-semibold" /> {vs}
        </>
      );
      detail = (
        <>
          {it.kind === "up" ? "Grew the most" : "Dropped the most"} · <Money amount={-it.amount} whole /> vs <Money amount={-it.previous} whole />
        </>
      );
      break;
    }
    case "largest": {
      icon = it.category ? iconByName(it.category.icon) : Receipt;
      color = it.category?.color ?? color;
      title = (
        <>
          Largest expense: {it.name} <Money amount={-it.amount} whole className="font-semibold" />
        </>
      );
      detail = `${it.category ? `${it.category.name} · ` : ""}${f.date(it.date)}`;
      break;
    }
    case "budgets": {
      icon = Target;
      color = it.over.length ? "var(--warning)" : "var(--income)";
      title = `${it.kept} of ${it.total} budgets kept`;
      detail = it.over.length ? `Over: ${it.over.map((c) => c.name).join(", ")}` : "Every budget within its limit";
      break;
    }
  }
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <IconTile icon={icon} color={color} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">{title}</p>
        <p className="mt-0.5 text-muted-foreground text-xs">{detail}</p>
      </div>
    </div>
  );
}

/* ---------- categories ---------- */

function Categories({ data, period, base, kind }: { data: MockData; period: Period; base: Currency; kind: "expense" | "income" }) {
  const rows = useMemo(() => categoryBreakdown(data, period, base, kind), [data, period, base, kind]);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const noPrev = rows.every((r) => !r.previous);
  const expense = kind === "expense";
  if (!expense && rows.length === 0) return null;
  // Link keeps the period (unit and how far back, or the custom range), so the category page opens on the same one.
  const href = (id: string) => `/transactions/category/${id}?${periodQuery(period)}`;
  return (
    <WidgetCard title={expense ? "Spending by category" : "Income sources"} action={<Money amount={expense ? -total : total} whole tone="muted" className="text-xs" />} list>
      {rows.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">Nothing spent in this {periodNoun(period)}.</p>
      ) : (
        rows.map((r) => <CategoryBreakdownRow key={r.category.id} row={r} href={href(r.category.id)} noDelta={noPrev} />)
      )}
    </WidgetCard>
  );
}

/* ---------- runway ---------- */

const fmtMonths = (m: number) => (!Number.isFinite(m) ? "∞" : m >= 24 ? `${Math.floor(m / 12)} years` : `${m.toFixed(1)} months`);

const dayFmt = dateFmt({ day: "numeric", month: "short", year: "numeric" });
const monthFmt = dateFmt({ month: "short" });
const monthYearFmt = dateFmt({ month: "short", year: "numeric" });

/** One forecast column: months, the date the money ends, the monthly spend behind it. */
function RunwayFigure({ label, marker, months, runsOut, burn, accent }: { label: string; marker: React.ReactNode; months: number; runsOut: Date | null; burn: number; accent?: boolean }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
        {marker}
        {label}
      </p>
      <p className={cn("mt-0.5 font-bold text-2xl tabular-nums tracking-tight", accent && "text-primary")}>{fmtMonths(months)}</p>
      <p className="font-medium text-sm tabular-nums">{runsOut ? `until ${dayFmt.format(runsOut)}` : "no end in sight"}</p>
      <p className="text-muted-foreground text-xs">
        <Money amount={-burn} whole /> / month
      </p>
    </div>
  );
}

function RunwayCards({ data, base }: { data: MockData; base: Currency }) {
  const f = useMemo(() => runwayForecast(data, base), [data, base]);
  const history = useMemo(() => runwayHistory(data, base), [data, base]);
  const extraDays =
    f.current.runsOut && f.budget.runsOut ? Math.round((f.budget.runsOut.getTime() - f.current.runsOut.getTime()) / 86_400_000) : 0;
  const capped = data.budgets.length;
  const rows: [string, React.ReactNode][] = [
    ["Available now", <Money key="a" amount={f.liquid} whole />],
    ["Spend based on", `${monthFmt.format(f.basis.from)} – ${monthYearFmt.format(f.basis.to)}`],
    ["Income", "not counted"],
    ["Budgets", capped === 0 ? "none set" : extraDays > 0 ? `${capped} capped · +${extraDays} days` : `${capped} capped · already within`],
  ];
  return (
    <>
      <WidgetCard title="Runway · today" className="flex flex-col gap-3 p-4">
        <div className="grid grid-cols-2 gap-3">
          <RunwayFigure label="Current spend" marker={<span className="h-0.5 w-3 rounded-full bg-warning" />} {...f.current} />
          <RunwayFigure label="Within budgets" marker={<span className="w-3 border-primary border-t-2 border-dashed" />} {...f.budget} accent />
        </div>
        <RunwayForecastChart points={f.points} />
        <dl className="flex flex-col divide-y divide-divider border-divider border-t text-xs">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </WidgetCard>
      <WidgetCard title="Runway over time" className="flex flex-col gap-2 p-3">
        {history.length < 2 ? (
          <p className="p-1 text-muted-foreground text-sm">Shows up after 3 full months of history.</p>
        ) : (
          <>
            <RunwayHistoryChart points={history} />
            <p className="px-1 text-muted-foreground text-xs">Months of runway at the end of each week. Below 3 months turns orange.</p>
          </>
        )}
      </WidgetCard>
    </>
  );
}

/* ---------- FX on transfers ---------- */

function FxCard({ data, period, base }: { data: MockData; period: Period; base: Currency }) {
  const { items, total } = useMemo(() => transferLosses(data, period, base), [data, period, base]);
  const pairs = transferPairs(data, items);
  const converted = items.filter((i) => i.converted).length;
  return (
    <WidgetCard title="FX on transfers" href={`/analytics/transfers?${periodQuery(period)}`} list>
      {converted === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">No currency conversions in this {periodNoun(period)}.</p>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3 p-4">
            <div>
              <Money amount={total} sign="always" tone="auto" className="block font-bold text-2xl tracking-tight" />
              <p className="text-muted-foreground text-xs">
                vs market rate · {converted} {converted === 1 ? "conversion" : "conversions"}
              </p>
            </div>
          </div>
          {pairs.map((p) => (
            <div key={p.pair} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium">{p.pair}</span>
                <span className="text-muted-foreground"> · {p.count}</span>
              </span>
              <Money amount={p.lossBase} sign="always" tone="auto" />
            </div>
          ))}
        </>
      )}
    </WidgetCard>
  );
}
