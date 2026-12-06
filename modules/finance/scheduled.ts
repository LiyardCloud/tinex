import type { Currency } from '@/core/models';
import { conv, currencyOf, type FinanceData, type FinanceScheduled, round2 } from './data';
import { buildFeed, type FeedItem } from './feed';

/** Forecast item: a scheduled occurrence or a future-dated transaction. It never turns into a transaction by itself (S1). */
export interface UpcomingItem {
  id: string;
  kind: 'expense' | 'income';
  name: string;
  date: Date;
  amount: number;
  currency: Currency;
  categoryId: string;
  accountId: string;
  source: 'scheduled' | 'future';
  /** The scheduled payment, for `source: 'scheduled'`. */
  scheduledId?: string;
}

export const WEEKS_PER_MONTH = 365.25 / 12 / 7;

/** Dates of a scheduled payment after `from` (exclusive) and up to `until` (inclusive), honouring the end date. */
export function occurrences(s: Pick<FinanceScheduled, 'nextDate' | 'repeat' | 'endDate'>, from: Date, until: Date, limit = 500): Date[] {
  const out: Date[] = [];
  const end = s.endDate ?? null;
  const d = new Date(s.nextDate);
  const anchorDay = d.getDate();
  for (let i = 0; d <= until && out.length < limit && i < 100_000; i++) {
    if (end && d > end) break;
    if (d > from) out.push(new Date(d));
    if (s.repeat === 'once') break;
    if (s.repeat === 'weekly') d.setDate(d.getDate() + 7);
    else if (s.repeat === 'daily') d.setDate(d.getDate() + 1);
    else {
      // Keep the day of month (31 Jan → 28 Feb → 31 Mar), not drift to the 28th.
      const step = s.repeat === 'monthly' ? 1 : 12;
      const y = d.getFullYear();
      const m = d.getMonth() + step;
      const last = new Date(y, m + 1, 0).getDate();
      d.setFullYear(y, m, Math.min(anchorDay, last));
    }
  }
  return out;
}

/** The next date after now, or null when the payment is over (a past «once», or past its end date). */
export const nextOccurrence = (s: Pick<FinanceScheduled, 'nextDate' | 'repeat' | 'endDate'>, now: Date = new Date()) =>
  occurrences(s, now, new Date(now.getFullYear() + 50, 0, 1), 1)[0] ?? null;

/** What the payment costs an average month, in `base`. A one-off counts nothing. */
export function scheduledMonthly(data: FinanceData, s: FinanceScheduled, base: Currency) {
  const v = conv(data, s.amount, currencyOf(data, s.accountId, base), base);
  const k =
    s.repeat === 'weekly' ? WEEKS_PER_MONTH : s.repeat === 'daily' ? 365.25 / 12 : s.repeat === 'monthly' ? 1 : s.repeat === 'yearly' ? 1 / 12 : 0;
  return round2(v * k);
}

export const endOfMonth = (now: Date = new Date()) => new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

/** Scheduled occurrences and future-dated transactions until `until`, soonest first. Forecast only. */
export function upcoming(data: FinanceData, until: Date, now: Date = new Date()): UpcomingItem[] {
  const items: UpcomingItem[] = [];
  for (const s of data.scheduled) {
    const currency = currencyOf(data, s.accountId, 'USD');
    for (const d of occurrences(s, now, until)) {
      items.push({
        id: `${s.id}@${d.toISOString()}`,
        kind: s.kind,
        name: s.name,
        date: d,
        amount: s.amount,
        currency,
        categoryId: s.categoryId,
        accountId: s.accountId,
        source: 'scheduled',
        scheduledId: s.id,
      });
    }
  }
  for (const tx of data.transactions) {
    if (tx.date > now && tx.date <= until) {
      items.push({
        id: tx.id,
        kind: tx.type,
        name: tx.description,
        date: tx.date,
        amount: tx.amount,
        currency: currencyOf(data, tx.accountId, 'USD'),
        categoryId: tx.categoryId,
        accountId: tx.accountId,
        source: 'future',
      });
    }
  }
  return items.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function upcomingTotals(data: FinanceData, items: UpcomingItem[], base: Currency) {
  let income = 0;
  let expense = 0;
  for (const i of items) {
    const v = conv(data, i.amount, i.currency, base);
    if (i.kind === 'income') income += v;
    else expense += v;
  }
  return { income: round2(income), expense: round2(expense) };
}

/** Header numbers for /scheduled: regular cost and income a month, and what is still due this month, in `base`. */
export function scheduledSummary(data: FinanceData, base: Currency, now: Date = new Date()) {
  let perMonth = 0;
  let incomePerMonth = 0;
  for (const s of data.scheduled) {
    if (!nextOccurrence(s, now)) continue;
    if (s.kind === 'income') incomePerMonth += scheduledMonthly(data, s, base);
    else perMonth += scheduledMonthly(data, s, base);
  }
  const month = upcoming(data, endOfMonth(now), now).filter((i) => i.source === 'scheduled' && i.kind === 'expense');
  return {
    perMonth: round2(perMonth),
    incomePerMonth: round2(incomePerMonth),
    leftThisMonth: upcomingTotals(data, month, base).expense,
    leftCount: month.length,
  };
}

/** Past transactions that look like this payment (same kind, category and name): its real history. */
export function scheduledHistory(data: FinanceData, s: FinanceScheduled, now: Date = new Date()): FeedItem[] {
  const name = s.name.trim().toLowerCase();
  return buildFeed(data, { kind: s.kind, categoryId: s.categoryId }).filter(
    (f) => f.type === 'tx' && f.tx.description.trim().toLowerCase() === name && f.date <= now,
  );
}

/** How many matching past transactions are in the payment's currency and their average; other currencies are left out so they don't mix. */
export function scheduledPaidStats(history: FeedItem[], currency: Currency): { count: number; average: number } {
  const paid = history.flatMap((f) => (f.type === 'tx' && f.tx.currency === currency ? [f.tx.amount] : []));
  return { count: paid.length, average: paid.length ? round2(paid.reduce((a, b) => a + b, 0) / paid.length) : 0 };
}

/** Dates left until the end date and what they cost together, in the payment's currency; null without an end date. */
export function scheduledRemaining(s: FinanceScheduled, now: Date = new Date()): { dates: Date[]; amount: number } | null {
  if (!s.endDate) return null;
  const dates = occurrences(s, now, s.endDate);
  return { dates, amount: round2(s.amount * dates.length) };
}

/** A month of the payments together, in `base` (a repeat group on /scheduled). */
export function scheduledMonthlyTotal(data: FinanceData, list: FinanceScheduled[], base: Currency): number {
  return round2(list.reduce((a, s) => a + scheduledMonthly(data, s, base), 0));
}

/** The payments' amounts together, each counted once, in `base` (the One-off group on /scheduled). */
export function scheduledAmountTotal(data: FinanceData, list: FinanceScheduled[], base: Currency): number {
  return round2(list.reduce((a, s) => a + scheduledMonthly(data, { ...s, repeat: 'monthly' }, base), 0));
}
