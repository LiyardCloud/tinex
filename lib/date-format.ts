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
