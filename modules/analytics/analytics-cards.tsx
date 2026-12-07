"use client";

import { useMemo } from "react";
import { CalendarDays, Gauge, Receipt, Target } from "lucide-react";
import { CategoryBreakdownRow } from "@/components/tinex/category-row";
import { RunwayForecastChart, RunwayHistoryChart, SpendingChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { periodQuery } from "@/components/tinex/period-switcher";
import { WidgetCard } from "@/components/tinex/widget-card";
import type { Currency } from "@/core/models";
import { dateFmt } from "@/lib/date-format";
import { iconByName } from "@/lib/icons";
import { barUnit, isCurrentPeriod, periodNoun, previousLabel, type Period } from "@/lib/period";
import { useFormat } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import {
  breakdownTotal,
  categoryBreakdown,
  type FinanceData,
  type Insight,
  periodInsights,
  periodTotals,
  previousSpan,
  runwayForecast,
  runwayHistory,
  spendingSeries,
  transferLosses,
  transferPairs,
  transfersMoved,
} from "@/modules/finance";

/**
 * Analytics cards (AN1 rev3): what was spent vs the previous period, on what, how long the money lasts and what
 * currency conversions cost. Numbers come from modules/finance; the cards only word and lay them out.
 */
interface CardProps {
  data: FinanceData;
  period: Period;
  base: Currency;
}

/* ---------- summary ---------- */

function Delta({ now, before, good }: { now: number; before: number; good: "up" | "down" }) {
  if (!before) return <span className="text-muted-foreground">—</span>;
  const d = ((now - before) / before) * 100;
  const bad = good === "up" ? d < 0 : d > 0;
  if (Math.round(d) === 0) return <span className="text-muted-foreground">same</span>;
  return (
    <span className={bad ? "text-expense" : "text-income"}>
      {d > 0 ? "▲" : "▼"} {Math.abs(Math.round(d))}%
    </span>
  );
}

/** "vs October"; for the current period "vs same days of November" (the comparison is cut at the same point). */
export function compareLabel(p: Period) {
  const base = previousLabel(p);
  if (!isCurrentPeriod(p) || p.unit === "custom") return base;
  return p.unit === "week" ? "vs same days last week" : base.replace(/^vs /, "vs same days of ");
}

export function PeriodSummaryCard({ data, period, base }: CardProps) {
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
          <p className={cn("font-semibold text-sm tabular-nums", rate === null ? "text-muted-foreground" : rate < 0 ? "text-expense" : "text-income")}>
            {rate === null ? "—" : `${rate}%`}
          </p>
        </div>
      </div>
    </WidgetCard>
  );
}

/* ---------- spending chart ---------- */

export function SpendingCard({ data, period, base }: CardProps) {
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

/** Between the chart and the categories: what happened in the period, in plain words. */
export function InsightsCard({ data, period, base }: CardProps) {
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
  // Full previous period (pace, daily average), not the "same days" span.
  const prevName = previousLabel(period).replace(/^vs /, "");
  let icon = Gauge;
  let color = "var(--muted-foreground)";
  let title: React.ReactNode;
  let detail: React.ReactNode;
  switch (it.kind) {
    case "pace": {
      color = it.previous > 0 && it.projected > it.previous ? "var(--expense)" : "var(--income)";
      title = (
        <>
          On pace to spend <Money amount={-it.projected} whole className="font-semibold" /> this {periodNoun(period)}
        </>
      );
      detail = (
        <>
          <Money amount={-it.spent} whole /> so far
          {it.previous > 0 && (
            <>
              {" "}
              · <Money amount={-it.previous} whole /> in {prevName}
            </>
          )}
        </>
      );
      break;
    }
    case "sofar": {
      icon = CalendarDays;
      color = it.previous > 0 && it.spent > it.previous ? "var(--expense)" : "var(--income)";
      title = (
        <>
          <Money amount={-it.spent} whole className="font-semibold" /> in the first {it.days === 1 ? "day" : `${it.days} days`}
        </>
      );
      detail =
        it.previous > 0 ? (
          <>
            <Money amount={-it.previous} whole /> {vs}
          </>
        ) : (
          `nothing ${vs}`
        );
      break;
    }
    case "daily": {
      icon = CalendarDays;
      color = it.previous > 0 && it.average > it.previous ? "var(--expense)" : "var(--income)";
      title = (
        <>
          <Money amount={-it.average} whole className="font-semibold" /> a day on average
        </>
      );
      detail =
        it.previous > 0 ? (
          <>
            <Money amount={-it.previous} whole /> a day in {prevName}
          </>
        ) : (
          `nothing in ${prevName}`
        );
      break;
    }
    case "up":
    case "down": {
      icon = iconByName(it.category.icon);
      color = it.category.color;
      title = (
        <>
          {it.category.name} <Money amount={it.amount - it.previous} sign="always" tone={it.kind === "up" ? "expense" : "income"} whole className="font-semibold" /> {vs}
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
      detail = `${it.category ? `${it.category.name} · ` : ""}${f.date(it.date.toISOString())}`;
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

/** Every expense category (or income source) of the period with its share and change; a row opens the category on the same period. */
export function CategoriesCard({ data, period, base, kind }: CardProps & { kind: "expense" | "income" }) {
  const rows = useMemo(() => categoryBreakdown(data, period, base, kind), [data, period, base, kind]);
  const total = breakdownTotal(rows);
  const noPrev = rows.every((r) => !r.previous);
  const expense = kind === "expense";
  if (!expense && rows.length === 0) return null;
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

/** Runway · today (two forecasts, the same function as Home) and how the number moved week by week. */
export function RunwayCards({ data, base }: { data: FinanceData; base: Currency }) {
  const f = useMemo(() => runwayForecast(data, base), [data, base]);
  const history = useMemo(() => runwayHistory(data, base), [data, base]);
  const extraDays = f.current.runsOut && f.budget.runsOut ? Math.round((f.budget.runsOut.getTime() - f.current.runsOut.getTime()) / 86_400_000) : 0;
  const capped = data.budgets.length;
  const rows: [string, React.ReactNode][] = [
    ["Cash and cards", <Money key="a" amount={f.liquid} whole />],
    // Confirmed wishes are money already promised (TNX-136); scheduled payments are in the spend already.
    ...(f.wishes > 0 ? ([["Confirmed wishes", <Money key="w" amount={-f.wishes} whole />]] as [string, React.ReactNode][]) : []),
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

/** Loss vs the saved market rate, fees included, for the period and by currency pair; opens /analytics/transfers on the same period. */
export function FxCard({ data, period, base }: CardProps) {
  const { items, total } = useMemo(() => transferLosses(data, period, base), [data, period, base]);
  const pairs = transferPairs(data, items, base);
  // Older conversions saved without a market rate have no known loss: counted apart, not as «0 lost».
  const rated = items.filter((i) => i.converted && i.hasRate).length;
  const unrated = items.filter((i) => i.converted && !i.hasRate).length;
  return (
    <WidgetCard title="FX on transfers" href={`/analytics/transfers?${periodQuery(period)}`} list>
      {rated + unrated === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">No currency conversions in this {periodNoun(period)}.</p>
      ) : (
        <>
          <div className="p-4">
            {rated > 0 && <Money amount={total} sign="always" tone="auto" className="block font-bold text-2xl tracking-tight" />}
            <p className="text-muted-foreground text-xs">{fxCountLabel(rated, unrated)}</p>
          </div>
          {pairs.map((p) => (
            <PairRow key={p.pair} pair={p.pair} count={`${p.count}`} loss={p.lossBase} />
          ))}
        </>
      )}
    </WidgetCard>
  );
}

/** «vs market rate · 2 conversions · 1 without a saved rate». */
function fxCountLabel(rated: number, unrated: number) {
  const parts = [];
  if (rated > 0) parts.push(`vs market rate · ${rated} ${rated === 1 ? "conversion" : "conversions"}`);
  if (unrated > 0) parts.push(`${unrated} ${unrated === 1 ? "conversion" : "conversions"} without a saved market rate, loss unknown`);
  return parts.join(" · ");
}

function PairRow({ pair, count, loss }: { pair: string; count: string; loss: number }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
      <span>
        <span className="font-medium">{pair}</span>
        <span className="text-muted-foreground"> · {count}</span>
      </span>
      <Money amount={loss} sign="always" tone="auto" />
    </div>
  );
}

/* ---------- /analytics/transfers ---------- */

/** Transfers page summary: the loss, its share of the money moved, how much moved and how many transfers. */
export function TransferSummaryCard({ data, period, base }: CardProps) {
  const { items, total } = useMemo(() => transferLosses(data, period, base), [data, period, base]);
  const moved = transfersMoved(data, items, base);
  const converted = items.filter((i) => i.converted).length;
  const unrated = items.filter((i) => i.converted && !i.hasRate).length;
  return (
    <WidgetCard title="Summary" className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">Vs market rate, fees included</p>
        <Money amount={total} sign="always" tone="auto" className="block font-bold text-3xl tracking-tight" />
        <p className="mt-1 text-muted-foreground text-xs">
          {moved ? `${Math.abs((total / moved) * 100).toFixed(2)}% of the money moved` : "Nothing moved"}
          {unrated > 0 && ` · ${unrated} without a saved market rate, not counted`}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Moved</p>
          <Money amount={moved} whole className="block font-semibold text-sm" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Transfers</p>
          <p className="font-semibold text-sm tabular-nums">
            {items.length} <span className="font-normal text-muted-foreground">· {converted} converted</span>
          </p>
        </div>
      </div>
    </WidgetCard>
  );
}

/** Loss by currency pair (transfers page). */
export function PairsCard({ data, period, base }: CardProps) {
  const pairs = useMemo(() => transferPairs(data, transferLosses(data, period, base).items, base), [data, period, base]);
  return (
    <WidgetCard title="By currency pair" list>
      {pairs.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">No conversions in this {periodNoun(period)}.</p>
      ) : (
        pairs.map((p) => <PairRow key={p.pair} pair={p.pair} count={`${p.count} ${p.count === 1 ? "transfer" : "transfers"}`} loss={p.lossBase} />)
      )}
    </WidgetCard>
  );
}
