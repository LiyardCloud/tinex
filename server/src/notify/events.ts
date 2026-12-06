import type { Currency, NotificationPrefs, NumberFormat } from '@/core/models';
import { budgetSpent, categoryBreakdown, type FinanceData, occurrences, periodTotals } from '@/modules/finance';
import type { PushMessage } from '../push/send';
import { localDay, previousCut, wallClock, zonedMidnight, zonedPeriod } from '../v1/time-zone';

/**
 * The notifications a check can send (TNX-129), as pure functions of the person's data and the moment: budgets at
 * 80 % and 100 % of the limit, scheduled payments of tomorrow, the weekly summary on Sunday evening. Each one has
 * a key in the notification log, so it goes out once; the caller filters what the log already has.
 */

export type NotificationKind = keyof NotificationPrefs;

export interface Notice {
  kind: NotificationKind;
  /** Log key: sent once per key. */
  key: string;
  /** Keys this one also settles (a budget over 100 % will not send its 80 % later). */
  settles: string[];
  message: PushMessage;
}

/** Scheduled payments of tomorrow go out from the 09:00 check on (a later check catches up when it failed). */
export const SCHEDULED_FROM_HOUR = 9;
/** The weekly summary goes out on Sunday from the 20:00 check on. */
export const WEEKLY_FROM_HOUR = 20;
/** A scheduled-payments notice lists at most this many by name. */
const MAX_NAMED = 3;

export interface NoticeContext {
  data: FinanceData;
  base: Currency;
  tz: string;
  now: Date;
  /** userSettings.numberFormat; unset → the app's default (uk-UA). */
  numberFormat?: NumberFormat;
}

/** Money as the app writes it (lib/prefs useFormat: narrow symbol), whole units: «4 230 ₴», «$1,250». */
export function money(amount: number, currency: Currency, locale: NumberFormat = 'uk-UA', sign = false): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    signDisplay: sign ? 'exceptZero' : 'auto',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(amount);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Budgets past 80 % / 100 % of the limit in their current window (calendar month or Monday week in `tz`). */
export function budgetNotices({ data, tz, now, numberFormat }: NoticeContext): Notice[] {
  const out: Notice[] = [];
  for (const b of data.budgets) {
    if (!(b.limit > 0)) continue;
    const window = zonedPeriod(tz, b.period, now);
    const spent = budgetSpent(data, b, window, now);
    const ratio = spent / b.limit;
    if (ratio < 0.8) continue;
    const name = data.categories.find((c) => c.id === b.categoryId)?.name ?? 'Budget';
    const span = b.period === 'week' ? 'this week' : 'this month';
    const fmt = (n: number) => money(n, b.currency, numberFormat);
    const key = (level: number) => `budget:${b.id}:${localDay(tz, window.start)}:${level}`;
    const url = '/budgets';
    if (ratio >= 1) {
      const over = spent - b.limit;
      out.push({
        kind: 'budgets',
        key: key(100),
        settles: [key(80)],
        message: {
          title: `${name}: budget is used up`,
          body: over >= 0.5 ? `Spent ${fmt(spent)} of ${fmt(b.limit)} ${span}, ${fmt(over)} over.` : `Spent ${fmt(spent)} of ${fmt(b.limit)} ${span}.`,
          url,
          tag: `budget-${b.id}`,
        },
      });
    } else {
      const daysLeft = Math.max(1, Math.ceil((window.end.getTime() - now.getTime()) / 86_400_000));
      out.push({
        kind: 'budgets',
        key: key(80),
        settles: [],
        message: {
          title: `${name}: ${Math.floor(ratio * 100)}% of the budget`,
          body: `Spent ${fmt(spent)} of ${fmt(b.limit)} ${span}. ${fmt(b.limit - spent)} left for ${plural(daysLeft, 'day', 'days')}.`,
          url,
          tag: `budget-${b.id}`,
        },
      });
    }
  }
  return out;
}

/**
 * The wall clock of `tz` at `at` as a Date in the process's own zone, so `occurrences` (which steps days and months
 * with local getters) counts calendar days of `tz` whatever zone the server runs in: «the 1st of every month» stored
 * as Kyiv midnight is the 30th or 31st in UTC, and stepping it there would land a day early.
 */
function wallDate(tz: string, at: Date): Date {
  const w = wallClock(tz, at);
  return new Date(w.y, w.m, w.d, w.h, w.mi, w.s);
}

/** Tomorrow's scheduled payments (and income), one notice, from 09:00 in `tz`. */
export function scheduledNotice({ data, tz, now, numberFormat }: NoticeContext): Notice | null {
  const w = wallClock(tz, now);
  if (w.h < SCHEDULED_FROM_HOUR) return null;
  const from = new Date(w.y, w.m, w.d + 1);
  const until = new Date(new Date(w.y, w.m, w.d + 2).getTime() - 1);
  const items = data.scheduled
    .filter((s) => occurrences({ nextDate: wallDate(tz, s.nextDate), repeat: s.repeat, endDate: s.endDate ? wallDate(tz, s.endDate) : undefined }, new Date(from.getTime() - 1), until, 1).length > 0)
    .map((s) => ({ name: s.name, kind: s.kind, amount: s.amount, accountId: s.accountId, currency: data.accounts.find((a) => a.id === s.accountId)?.currency ?? 'USD' }));
  if (!items.length) return null;
  const signed = (i: (typeof items)[number]) => money(i.kind === 'expense' ? -i.amount : i.amount, i.currency, numberFormat, true);
  const named = items.slice(0, MAX_NAMED).map((i) => `${i.name} ${signed(i)}`).join(', ');
  const rest = items.length - MAX_NAMED;
  const one = items.length === 1 ? items[0] : null;
  const account = one ? data.accounts.find((a) => a.id === one.accountId)?.name : undefined;
  return {
    kind: 'scheduled',
    key: `scheduled:${localDay(tz, zonedMidnight(tz, w.y, w.m, w.d + 1))}`,
    settles: [],
    message: {
      title: one ? `Tomorrow: ${one.name}` : `Tomorrow: ${plural(items.length, 'scheduled payment', 'scheduled payments')}`,
      body: one ? `${signed(one)}${account ? ` · ${account}` : ''}` : rest > 0 ? `${named} and ${rest} more.` : `${named}.`,
      url: '/scheduled',
      tag: 'scheduled',
    },
  };
}

/** Sunday from 20:00 in `tz`: spent this week, the change against last week to the same moment, the top category. */
export function weeklyNotice({ data, base, tz, now, numberFormat }: NoticeContext): Notice | null {
  const w = wallClock(tz, now);
  if (w.dow !== 6 || w.h < WEEKLY_FROM_HOUR) return null;
  const week = zonedPeriod(tz, 'week', now);
  const prev = previousCut(week, zonedPeriod(tz, 'week', now, -1), now);
  const cur = periodTotals(data, week, base, undefined, now);
  // A week with nothing recorded: no summary (the app was not used; «you spent 0» is noise).
  if (cur.expense <= 0 && cur.income <= 0) return null;
  const before = periodTotals(data, prev, base, undefined, now);
  const top = categoryBreakdown(data, week, base, 'expense', now)
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount)[0];
  const fmt = (n: number) => money(n, base, numberFormat);
  const parts: string[] = [];
  if (before.expense > 0 && cur.expense > 0) {
    const change = Math.round(((cur.expense - before.expense) / before.expense) * 100);
    parts.push(change === 0 ? 'Same as last week.' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than last week.`);
  }
  if (top) parts.push(`Most on ${top.category.name}: ${fmt(top.amount)}.`);
  if (!parts.length) parts.push(`Income ${fmt(cur.income)}.`);
  return {
    kind: 'weekly',
    key: `weekly:${localDay(tz, week.start)}`,
    settles: [],
    message: { title: `This week you spent ${fmt(cur.expense)}`, body: parts.join(' '), url: '/analytics?unit=week', tag: 'weekly' },
  };
}

/** Everything due now that the person's switches allow. */
export function dueNotices(ctx: NoticeContext, prefs: NotificationPrefs): Notice[] {
  return [
    ...(prefs.budgets ? budgetNotices(ctx) : []),
    ...(prefs.scheduled ? [scheduledNotice(ctx)] : []),
    ...(prefs.weekly ? [weeklyNotice(ctx)] : []),
  ].filter((n): n is Notice => n !== null);
}
