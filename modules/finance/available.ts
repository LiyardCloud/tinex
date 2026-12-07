import type { Currency } from '@/core/models';
import { balancesBase, isLiquid } from './accounts';
import { type FinanceData, round2 } from './data';
import { upcoming, upcomingTotals } from './scheduled';
import { confirmedWishes } from './wish-status';

/** How far ahead planned spending is taken off Available. */
export const PLANNED_DAYS = 30;

export interface AvailableBalance {
  /** Every active account. */
  total: number;
  /** Active accounts that are not savings: cash and cards. */
  cash: number;
  savings: number;
  /** Scheduled payments and future-dated expenses on cash and cards in the next 30 days. */
  scheduled: number;
  /** Confirmed wishes. */
  wishes: number;
  /** Money free to spend: cash and cards minus what is planned (TNX-136, decision 07.12). */
  available: number;
}

/**
 * Available = Total − Savings − planned spending of the next 30 days (scheduled payments and future-dated expenses
 * on cash and card accounts; incomes are not counted) − confirmed wishes. One function for Home, Analytics and
 * `/v1/summary`.
 */
export function availableBalance(data: FinanceData, base: Currency, now: Date = new Date()): AvailableBalance {
  const { total, liquid } = balancesBase(data, base, now);
  const until = new Date(now.getTime() + PLANNED_DAYS * 86_400_000);
  const planned = upcoming(data, until, now).filter((i) => {
    if (i.kind !== 'expense') return false;
    const account = i.accountId ? data.accountById.get(i.accountId) : undefined;
    // A payment from a savings account does not touch the money to spend.
    return !account || isLiquid(account);
  });
  const scheduled = upcomingTotals(data, planned, base).expense;
  const wishes = confirmedWishes(data, base);
  return { total, cash: liquid, savings: round2(total - liquid), scheduled, wishes, available: round2(liquid - scheduled - wishes) };
}
