"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFormat } from "@/lib/prefs";
import type { Currency } from "@/lib/mock/types";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;

interface TipProps {
  active?: boolean;
  label?: string;
  payload?: { name?: string; value?: number | null; color?: string }[];
  currency?: Currency;
  /** Runway history: values are months, not money. */
  months?: boolean;
}

function ChartTooltip({ active, label, payload, currency, months }: TipProps) {
  const f = useFormat();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-lg">
      <p className="mb-0.5 text-muted-foreground">{label}</p>
      {payload
        .filter((p) => p.value !== null && p.value !== undefined)
        .map((p) => (
          <p key={p.name} className="font-medium tabular-nums" style={{ color: p.color }}>
            {payload.length > 1 && `${p.name}: `}
            {months ? `${p.value} months` : f.money(p.value ?? 0, currency)}
          </p>
        ))}
    </div>
  );
}

const compact = (locale: string) => (v: number) => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(v);

/**
 * Balance over time. Y axis is NOT from zero (prod chart was flat — TNX-49):
 * domain is fitted to the data so movement is visible.
 */
export function BalanceChart({ points, currency, height = 180, color = "var(--primary)", yWidth = 44 }: { points: { label: string; value: number }[]; currency?: Currency; height?: number; /** Y-axis label width; wider for negative balances. */ yWidth?: number; /** Line and fill (account page: the account color). */ color?: string }) {
  const { locale } = useFormat();
  const id = `bal-${color.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <AreaChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axis} width={yWidth} domain={[(min: number) => Math.floor(min - Math.abs(min) * 0.03), (max: number) => Math.ceil(max + Math.abs(max) * 0.03)]} tickFormatter={compact(locale)} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ stroke: "var(--border)" }} />
          <Area type="monotone" dataKey="value" name="Balance" stroke={color} strokeWidth={2} fill={`url(#${id})`} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Income vs spent per month. */
export function TrendChart({ months, height = 200 }: { months: { label: string; income: number; expense: number }[]; height?: number }) {
  const { locale } = useFormat();
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <BarChart data={months} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} width={58} tickFormatter={compact(locale)} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
          <Bar dataKey="income" name="Income" fill="var(--income)" radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Bar dataKey="expense" name="Spent" fill="var(--expense)" radius={[4, 4, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Runway projection: balance going down month by month with no income assumed. */
export function ProjectionChart({ points, height = 180 }: { points: { label: string; value: number }[]; height?: number }) {
  const { locale } = useFormat();
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <AreaChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="proj" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--warning)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--warning)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={28} />
          <YAxis {...axis} width={58} tickFormatter={compact(locale)} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
          <Area type="linear" dataKey="value" name="Projected" stroke="var(--warning)" strokeWidth={2} strokeDasharray="5 4" fill="url(#proj)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * One category over the last periods: line with a gradient fill in the category color (T1 comment: line, not bars).
 * The selected period is the last point, marked with a dot.
 */
export function CategoryTrendChart({ points, color, height = 180 }: { points: { label: string; value: number; current: boolean }[]; color: string; height?: number }) {
  const { locale } = useFormat();
  const id = `cat-${color.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.4} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={16} />
          <YAxis {...axis} width={58} tickFormatter={compact(locale)} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
          <Area
            type="monotone"
            dataKey="value"
            name="Spent"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${id})`}
            dot={(d: { cx?: number; cy?: number; index?: number }) =>
              points[d.index ?? 0]?.current ? <circle key="cur" cx={d.cx} cy={d.cy} r={4} fill={color} stroke="var(--card)" strokeWidth={2} /> : <g key={d.index} />
            }
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Spending per day / week / month of the period (Analytics). Line with a gradient in the expense color (AN1 comment:
 * line, not bars, like the category chart); the dashed line = the same points of the previous period.
 */
export function SpendingChart({ points, height = 200 }: { points: { label: string; spent: number | null; previous: number | null }[]; height?: number }) {
  const { locale } = useFormat();
  const last = points.reduce((n, p, i) => (p.spent !== null ? i : n), -1);
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="spend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--expense)" stopOpacity={0.4} />
              <stop offset="100%" stopColor="var(--expense)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={16} />
          <YAxis {...axis} width={58} tickFormatter={compact(locale)} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
          <Line type="monotone" dataKey="previous" name="Previous" stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} activeDot={false} />
          <Area
            type="monotone"
            dataKey="spent"
            name="Spent"
            stroke="var(--expense)"
            strokeWidth={2}
            fill="url(#spend-fill)"
            activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
            // Dot on the latest point: "today" in the current period, and still visible on day 1 when there is no line yet.
            dot={(d: { cx?: number; cy?: number; index?: number }) =>
              d.index === last ? <circle key="last" cx={d.cx} cy={d.cy} r={4} fill="var(--expense)" stroke="var(--card)" strokeWidth={2} /> : <g key={d.index} />
            }
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Two runway forecasts: Available balance going down at the current spend and within budgets. No income assumed. */
export function RunwayForecastChart({ points, height = 180 }: { points: { label: string; current: number; budget: number }[]; height?: number }) {
  const { locale } = useFormat();
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <LineChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axis} width={58} tickFormatter={compact(locale)} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
          <Line type="linear" dataKey="current" name="Current spend" stroke="var(--warning)" strokeWidth={2} dot={false} />
          <Line type="linear" dataKey="budget" name="Within budgets" stroke="var(--primary)" strokeWidth={2} strokeDasharray="5 4" dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** How the runway number moved week by week; the last point is today. */
export function RunwayHistoryChart({ points, height = 160 }: { points: { label: string; value: number }[]; height?: number }) {
  // Bars, one per week (AN1 rev3 comment): green from 3 months up, orange below; the current week is solid.
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <BarChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axis} width={32} domain={[0, (max: number) => Math.ceil(max + 0.5)]} tickFormatter={(v: number) => `${v}`} />
          <ReferenceLine y={3} stroke="var(--warning)" strokeDasharray="3 3" strokeOpacity={0.6} />
          <Tooltip content={<ChartTooltip months />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
          <Bar dataKey="value" name="Runway" radius={[3, 3, 0, 0]} maxBarSize={28}>
            {points.map((p, i) => (
              <Cell key={p.label + i} fill={p.value < 3 ? "var(--warning)" : "var(--primary)"} fillOpacity={i === points.length - 1 ? 1 : 0.55} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * A budget in its past months / weeks (B1): one bar per window, the dashed line is the limit.
 * Over the limit = expense red, within = the category color; the current window is solid.
 */
export function BudgetHistoryChart({ points, limit, color, currency, height = 180 }: { points: { label: string; spent: number; current: boolean }[]; limit: number; color: string; currency: Currency; height?: number }) {
  const { locale } = useFormat();
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        <BarChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={16} />
          <YAxis {...axis} width={58} domain={[0, (max: number) => Math.max(max, limit) * 1.1]} tickFormatter={compact(locale)} />
          <ReferenceLine y={limit} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
          <Bar dataKey="spent" name="Spent" radius={[3, 3, 0, 0]} maxBarSize={28}>
            {points.map((p, i) => (
              <Cell key={p.label + i} fill={p.spent > limit ? "var(--expense)" : color} fillOpacity={p.current ? 1 : 0.55} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
