import type { Period, PeriodKind } from '@/lib/period';

/**
 * Periods in the person's time zone. The app counts «this month», weeks and days in the device's local time
 * (lib/period.ts); the server runs in UTC. These helpers build the same periods as exact instants for any IANA
 * zone, without touching the process zone, so modules/finance (which compares instants) gives the app's numbers.
 */

/** Most Tinex users are in Ukraine (Monobank, PrivatBank imports); a caller can pass its own zone. */
export const DEFAULT_TIME_ZONE = 'Europe/Kyiv';

const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
    formatters.set(tz, f);
  }
  return f;
}

/** An IANA zone name the runtime knows (`Europe/Kyiv`, `UTC`, `America/New_York`). */
export function validTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The wall clock in `tz` at `at`: year, month 0–11, day, time, weekday (Monday = 0). */
export function wallClock(tz: string, at: Date) {
  const p = Object.fromEntries(formatter(tz).formatToParts(at).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month) - 1, d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second), dow: WEEKDAYS.indexOf(p.weekday) };
}

/** How far the wall clock in `tz` is ahead of UTC at the instant `at` (ms). */
function offsetAt(tz: string, at: number): number {
  const w = wallClock(tz, new Date(at));
  return Date.UTC(w.y, w.m, w.d, w.h, w.mi, w.s) - Math.floor(at / 1000) * 1000;
}

/** The instant of midnight in `tz` on a calendar day; month and day may overflow (`Date.UTC` rules). */
export const zonedMidnight = (tz: string, y: number, m: number, d: number): Date => zonedTime(tz, y, m, d, 0);

/** The instant when the wall clock in `tz` shows `h`:00 on a calendar day (month and day may overflow). */
export function zonedTime(tz: string, y: number, m: number, d: number, h: number): Date {
  const wall = Date.UTC(y, m, d, h);
  let at = wall - offsetAt(tz, wall);
  // Near a DST switch the offset at the guess differs from the offset at the answer: correct once.
  const again = wall - offsetAt(tz, at);
  if (again !== at) at = again;
  return new Date(at);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The calendar day of `at` in `tz`, as `YYYY-MM-DD`. */
export function localDay(tz: string, at: Date): string {
  const w = wallClock(tz, at);
  return `${w.y}-${pad(w.m + 1)}-${pad(w.d)}`;
}

export type CalendarUnit = 'week' | 'month' | 'quarter' | 'year';

/** The week / month / quarter / year containing `anchor` in `tz`, moved by `n` units (lib/period periodOf + shiftPeriod). */
export function zonedPeriod(tz: string, unit: CalendarUnit, anchor: Date, n = 0): Period {
  const w = wallClock(tz, anchor);
  const at = (y: number, m: number, d: number) => zonedMidnight(tz, y, m, d);
  switch (unit) {
    case 'week': {
      const d = w.d - w.dow + 7 * n;
      return { unit, start: at(w.y, w.m, d), end: at(w.y, w.m, d + 7) };
    }
    case 'month':
      return { unit, start: at(w.y, w.m + n, 1), end: at(w.y, w.m + n + 1, 1) };
    case 'quarter': {
      const q = Math.floor(w.m / 3) * 3 + 3 * n;
      return { unit, start: at(w.y, q, 1), end: at(w.y, q + 3, 1) };
    }
    case 'year':
      return { unit, start: at(w.y + n, 0, 1), end: at(w.y + n + 1, 0, 1) };
  }
}

/** Days `from`–`to` (`YYYY-MM-DD`, both inclusive) in `tz`, moved by `n` lengths (lib/period customPeriod + shiftPeriod). */
export function zonedRange(tz: string, from: string, to: string, n = 0): Period {
  let [a, b] = [from, to].map((s) => s.split('-').map(Number));
  if (Date.UTC(a[0], a[1] - 1, a[2]) > Date.UTC(b[0], b[1] - 1, b[2])) [a, b] = [b, a];
  const days = Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / DAY_MS) + 1;
  const kind: PeriodKind = 'custom';
  return { unit: kind, start: zonedMidnight(tz, a[0], a[1] - 1, a[2] + days * n), end: zonedMidnight(tz, b[0], b[1] - 1, b[2] + 1 + days * n) };
}

/** The period before `p`; while `p` is running, cut at the same point (modules/finance previousSpan). */
export function previousCut(p: Period, before: Period, now: Date): Period {
  if (!(now >= p.start && now < p.end)) return before;
  const end = new Date(before.start.getTime() + (now.getTime() - p.start.getTime()));
  return { ...before, end: end < before.end ? end : before.end };
}
