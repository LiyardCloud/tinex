/**
 * One date formatter for the UI (en-GB). ICU's en-GB writes September as "Sept" in short form;
 * every other month is three letters, so it is normalised to "Sep".
 */
export function dateFmt(options: Intl.DateTimeFormatOptions): { format: (date: Date | number) => string } {
  const f = new Intl.DateTimeFormat("en-GB", options);
  return { format: (date) => f.format(date).replace(/\bSept\b/, "Sep") };
}
