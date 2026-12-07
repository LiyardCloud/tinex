import type { Currency } from '@/core/models';
import { dateFmt } from '@/lib/date-format';
import { balancesBase } from './accounts';
import { monthlyLimit } from './budgets';
import { conv, currencyOf, type FinanceData, round2 } from './data';
import { confirmedWishes } from './wish-status';

/** First day of the first calendar month fully covered by the data (null = no transactions). */
function firstFullMonth(data: FinanceData): Date | null {
  if (data.transactions.length === 0) return null;
  const d = data.transactions.reduce((m, t) => (t.date < m ? t.date : m), data.transactions[0].date);
  return d.getDate() === 1 && d.getHours() < 1 ? new Date(d.getFullYear(), d.getMonth(), 1) : new Date(d.getFullYear(), d.getMonth() + 1, 1);
}

/**
 * Monthly spend: the average of the 3 full months before `at`'s month, income never counted.
 * With `budgets`, a budgeted category counts at most its limit: «if you keep to your budgets».
 */
export function monthlyBurn(data: FinanceData, base: Currency, at: Date, budgets: boolean): number {
  const from = new Date(at.getFullYear(), at.getMonth() - 3, 1);
  const to = new Date(at.getFullYear(), at.getMonth(), 1);
  const byCat = new Map<string, number>();
  for (const tx of data.counted) {
    if (tx.type !== 'expense') continue;
    if (tx.date < from || tx.date >= to) continue;
    byCat.set(tx.categoryId, (byCat.get(tx.categoryId) ?? 0) + conv(data, tx.amount, currencyOf(data, tx.accountId, base), base) / 3);
  }
  let burn = 0;
  for (const [cat, avg] of byCat) {
    const b = budgets ? data.budgets.find((x) => x.categoryId === cat) : undefined;
    burn += b ? Math.min(avg, conv(data, monthlyLimit(b), b.currency, base)) : avg;
  }
  return burn;
}

export interface RunwayForecast {
  /** Cash and cards. */
  liquid: number;
  /** Confirmed wishes, taken off before the forecast (TNX-136). */
  wishes: number;
  /** What the forecast spends: cash and cards minus confirmed wishes. Scheduled payments are not taken off:
   * they are already in the spend of the last 3 months. */
  capital: number;
  current: { burn: number; months: number; runsOut: Date | null };
  budget: { burn: number; months: number; runsOut: Date | null };
  /** The 3 full months the spend is averaged over. */
  basis: { from: Date; to: Date };
  /** Available balance going down month by month, for both forecasts. */
  points: { label: string; current: number; budget: number }[];
}

/**
 * Runway — one function for Home and Analytics. Two forecasts from cash and cards minus confirmed wishes (TNX-136),
 * no income assumed: the spend of the last 3 full months, and the same spend with budgeted categories capped.
 */
export function runwayForecast(data: FinanceData, base: Currency, now: Date = new Date()): RunwayForecast {
  const { liquid } = balancesBase(data, base, now);
  const wishes = confirmedWishes(data, base);
  const capital = round2(liquid - wishes);
  const cur = monthlyBurn(data, base, now, false);
  const bud = monthlyBurn(data, base, now, true);
  const months = (burn: number) => (burn > 0 ? Math.max(capital, 0) / burn : Infinity);
  const longest = Math.max(months(cur), months(bud));
  const horizon = Number.isFinite(longest) ? Math.min(Math.ceil(longest) + 1, 36) : 12;
  const month = dateFmt({ month: 'short' });
  // «Dec '26», not «Dec 26» (reads like a date).
  const label = (d: Date) => `${month.format(d)} '${String(d.getFullYear()).slice(2)}`;
  const points = Array.from({ length: horizon + 1 }, (_, i) => ({
    label: label(new Date(now.getFullYear(), now.getMonth() + i, 1)),
    current: Math.max(0, round2(capital - cur * i)),
    budget: Math.max(0, round2(capital - bud * i)),
  }));
  // Date the money ends: whole months added, then the fraction of the month it lands in.
  const runsOut = (m: number) => {
    if (!Number.isFinite(m)) return null;
    const whole = Math.floor(m);
    const d = new Date(now.getFullYear(), now.getMonth() + whole, now.getDate());
    const len = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(d.getDate() + Math.round((m - whole) * len));
    return d;
  };
  const basis = { from: new Date(now.getFullYear(), now.getMonth() - 3, 1), to: new Date(now.getFullYear(), now.getMonth() - 1, 1) };
  return {
    liquid,
    wishes,
    capital,
    current: { burn: round2(cur), months: months(cur), runsOut: runsOut(months(cur)) },
    budget: { burn: round2(bud), months: months(bud), runsOut: runsOut(months(bud)) },
    basis,
    points,
  };
}

/**
 * Runway as it was week by week: cash and cards on that day / the spend of the 3 full months before it.
 * Starts once 3 full months of data exist; the last point is today and equals the Home number: it also takes
 * off the confirmed wishes (TNX-136). Past points do not, wishes have no history.
 */
export function runwayHistory(data: FinanceData, base: Currency, now: Date = new Date()): { label: string; value: number }[] {
  const first = firstFullMonth(data);
  if (!first) return [];
  const start = new Date(first.getFullYear(), first.getMonth() + 3, 1);
  if (start > now) return [];
  const label = dateFmt({ day: 'numeric', month: 'short' });
  const out: { label: string; value: number }[] = [];
  const point = (at: Date, wishes = 0) => {
    const burn = monthlyBurn(data, base, at, false);
    if (burn <= 0) return;
    const capital = Math.max(0, balancesBase(data, base, at).liquid - wishes);
    out.push({ label: label.format(at), value: Math.round((capital / burn) * 10) / 10 });
  };
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59);
  while (d < now) {
    point(new Date(d));
    d.setDate(d.getDate() + 7);
  }
  point(now, confirmedWishes(data, base));
  return out;
}
