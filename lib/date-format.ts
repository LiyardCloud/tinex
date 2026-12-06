import type { DateFormat } from "@/core/models";

/**
 * One date formatter for the UI (en-GB). ICU's en-GB writes September as "Sept" in short form;
 * every other month is three letters, so it is normalised to "Sep".
 */
export function dateFmt(options: Intl.DateTimeFormatOptions): { format: (date: Date | number) => string } {
  const f = new Intl.DateTimeFormat("en-GB", options);
  return { format: (date) => f.format(date).replace(/\bSept\b/, "Sep") };
}

/** «6 Dec» — a day in a row or a hint; takes a Date or an ISO string. */
export const shortDate = (d: Date | string) => dateFmt({ day: "numeric", month: "short" }).format(new Date(d));

/** «today», «tomorrow», «in 5 days» — calendar days from now; a past day is «today». */
export function inDays(d: Date, now = new Date()) {
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const n = Math.round((a - b) / 86_400_000);
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  return `in ${n} days`;
}

/* ---------- Date fields (TNX-126) ---------- */
// Fields hold a day as `YYYY-MM-DD` and a time as `HH:MM` (what the native inputs used to give), and show them in
// the format chosen in Settings: the browser's own date input follows the system language (MM/DD/YYYY in English).

export const DEFAULT_DATE_FORMAT: DateFormat = "dmy";

/** Settings options, the label is a sample day. */
export const DATE_FORMAT_OPTIONS: { id: DateFormat; label: string }[] = [
  { id: "dmy", label: "06.12.2026" },
  { id: "mdy", label: "12/06/2026" },
  { id: "ymd", label: "2026-12-06" },
];

const two = (n: number) => String(n).padStart(2, "0");

/** `2026-12-06` → «06.12.2026» / «12/06/2026» / «2026-12-06»; anything else as it is. */
export function formatDay(ymd: string, format: DateFormat = DEFAULT_DATE_FORMAT): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const [, y, mo, d] = m;
  return format === "mdy" ? `${mo}/${d}/${y}` : format === "ymd" ? `${y}-${mo}-${d}` : `${d}.${mo}.${y}`;
}

/** The `YYYY-MM-DD` of a real calendar day, or null (31.02 is not one). */
function ymdOf(y: number, mo: number, d: number): string | null {
  if (!(y >= 1000 && y <= 9999 && mo >= 1 && mo <= 12 && d >= 1)) return null;
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return `${y}-${two(mo)}-${two(d)}`;
}

/**
 * What a person typed in a date field, read in the chosen format: any of `. / - ,` or spaces between the parts,
 * one or two digits for day and month, a two-digit year is 20xx (one or three digits: not a day yet), no year means `year`. `2026-12-06` is always read
 * as year-month-day. null when it is not a real day.
 */
export function parseDay(text: string, format: DateFormat = DEFAULT_DATE_FORMAT, year = new Date().getFullYear()): string | null {
  const parts = text.trim().split(/[\s./,-]+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  const fullYear = (y: number, raw: string) => (raw.length === 2 ? 2000 + y : raw.length === 4 ? y : NaN);
  if (parts[0].length === 4) return parts.length === 3 ? ymdOf(nums[0], nums[1], nums[2]) : null;
  if (format === "ymd") {
    // «26-12-06» or, without the year, «12-06»: month before day.
    if (parts.length === 3) return ymdOf(fullYear(nums[0], parts[0]), nums[1], nums[2]);
    return ymdOf(year, nums[0], nums[1]);
  }
  const [a, b] = format === "mdy" ? [nums[1], nums[0]] : [nums[0], nums[1]];
  const y = parts.length === 3 ? fullYear(nums[2], parts[2]) : year;
  return ymdOf(y, b, a);
}

/** «9:30», «0930», «930», «21.30», «9» → `HH:MM` (24 hours), or null. */
export function parseTime(text: string): string | null {
  const t = text.trim();
  let h: number;
  let m: number;
  const sep = /^(\d{1,2})[\s:.,-](\d{1,2})$/.exec(t);
  if (sep) [h, m] = [Number(sep[1]), Number(sep[2])];
  else if (/^\d{1,2}$/.test(t)) [h, m] = [Number(t), 0];
  else if (/^\d{3,4}$/.test(t)) [h, m] = [Number(t.slice(0, -2)), Number(t.slice(-2))];
  else return null;
  return h <= 23 && m <= 59 ? `${two(h)}:${two(m)}` : null;
}
