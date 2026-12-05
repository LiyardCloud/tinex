import { dateFmt } from "@/lib/date-format";

/** Calendar periods for analytics and account details. Weeks start on Monday. */
export type PeriodUnit = "week" | "month" | "quarter" | "year";
/** "custom" = any From–To range (02.12, Analytics). Arrows move it by its own length. */
export type PeriodKind = PeriodUnit | "custom";

export const PERIOD_UNITS: { id: PeriodUnit; label: string }[] = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "quarter", label: "Quarter" },
  { id: "year", label: "Year" },
];

export interface Period {
  unit: PeriodKind;
  /** Inclusive start, local midnight. */
  start: Date;
  /** Exclusive end, local midnight. */
  end: Date;
}

export function periodOf(unit: PeriodUnit, anchor: Date = new Date()): Period {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  switch (unit) {
    case "week": {
      const start = new Date(y, m, anchor.getDate());
      const dow = (start.getDay() + 6) % 7; // Monday = 0
      start.setDate(start.getDate() - dow);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      return { unit, start, end };
    }
    case "month":
      return { unit, start: new Date(y, m, 1), end: new Date(y, m + 1, 1) };
    case "quarter": {
      const q = Math.floor(m / 3) * 3;
      return { unit, start: new Date(y, q, 1), end: new Date(y, q + 3, 1) };
    }
    case "year":
      return { unit, start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1) };
  }
}

const DAY_MS = 86_400_000;

/** Whole days in the period (DST-safe). */
export function periodDays(p: Period): number {
  return Math.max(1, Math.round((p.end.getTime() - p.start.getTime()) / DAY_MS));
}

/** A From–To range, both days inclusive, swapped if given backwards. */
export function customPeriod(from: Date, to: Date): Period {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { unit: "custom", start: new Date(a.getFullYear(), a.getMonth(), a.getDate()), end: new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1) };
}

/** Moves the period by n whole units (arrows move by the selected unit, not always by a week). A custom range moves by its length. */
export function shiftPeriod(p: Period, n: number): Period {
  if (p.unit === "custom") {
    const days = periodDays(p) * n;
    const start = new Date(p.start);
    start.setDate(start.getDate() + days);
    const end = new Date(p.end);
    end.setDate(end.getDate() + days);
    return { unit: "custom", start, end };
  }
  const a = new Date(p.start);
  if (p.unit === "week") a.setDate(a.getDate() + 7 * n);
  if (p.unit === "month") a.setMonth(a.getMonth() + n);
  if (p.unit === "quarter") a.setMonth(a.getMonth() + 3 * n);
  if (p.unit === "year") a.setFullYear(a.getFullYear() + n);
  return periodOf(p.unit, a);
}

export function containsDate(p: Period, iso: string): boolean {
  const t = new Date(iso).getTime();
  return t >= p.start.getTime() && t < p.end.getTime();
}

export function isCurrentPeriod(p: Period, now: Date = new Date()): boolean {
  return now >= p.start && now < p.end;
}

const fmt = (o: Intl.DateTimeFormatOptions) => dateFmt(o);

export function periodLabel(p: Period): string {
  switch (p.unit) {
    case "custom":
    case "week": {
      const last = new Date(p.end);
      last.setDate(last.getDate() - 1);
      if (p.unit === "custom" && periodDays(p) === 1) return fmt({ day: "numeric", month: "short", year: "numeric" }).format(p.start);
      const sameYear = last.getFullYear() === p.start.getFullYear();
      const sameMonth = sameYear && last.getMonth() === p.start.getMonth();
      const from = fmt(sameMonth ? { day: "numeric" } : sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }).format(p.start);
      return `${from} – ${fmt({ day: "numeric", month: "short", year: "numeric" }).format(last)}`;
    }
    case "month":
      return fmt({ month: "long", year: "numeric" }).format(p.start);
    case "quarter":
      return `Q${Math.floor(p.start.getMonth() / 3) + 1} ${p.start.getFullYear()}`;
    case "year":
      return String(p.start.getFullYear());
  }
}

/** "vs October", "vs last week" — label for the comparison with the previous period. */
export function previousLabel(p: Period): string {
  const prev = shiftPeriod(p, -1);
  if (p.unit === "month") return `vs ${fmt({ month: "long" }).format(prev.start)}`;
  if (p.unit === "week") return "vs previous week";
  if (p.unit === "custom") return `vs previous ${periodDays(p)} days`;
  return `vs ${periodLabel(prev)}`;
}

/** Local YYYY-MM-DD key, used to group by day. */
export function dayKey(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The word for the period in copy: "this month", "in this week"; a custom range is "period". */
export function periodNoun(p: Period): string {
  return p.unit === "custom" ? "period" : p.unit;
}

/** One bar of the spending chart: days for a week or month, weeks for a quarter, months for a year.
 * A custom range by its length: up to 62 days by day, up to 200 by week, longer by month. */
export function barUnit(p: Period): "day" | "week" | "month" {
  if (p.unit === "custom") {
    const d = periodDays(p);
    return d <= 62 ? "day" : d <= 200 ? "week" : "month";
  }
  return p.unit === "year" ? "month" : p.unit === "quarter" ? "week" : "day";
}
