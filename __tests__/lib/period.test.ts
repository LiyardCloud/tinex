import {
  barUnit,
  containsDate,
  customPeriod,
  dayKey,
  isCurrentPeriod,
  periodDays,
  periodLabel,
  periodNoun,
  periodOf,
  previousLabel,
  shiftPeriod,
  type Period,
} from '@/lib/period';
import { periodFromQuery, periodQuery } from '@/components/tinex/period-switcher';

// Dates are local (jest pins TZ=Europe/Kyiv); d(2026, 12, 6) = 6 Dec 2026.
const d = (y: number, m: number, day: number, h = 0, min = 0) => new Date(y, m - 1, day, h, min);
const range = (p: Period) => [dayKey(p.start), dayKey(p.end)];

describe('periodOf', () => {
  it('week starts on Monday, for any day of the week', () => {
    expect(range(periodOf('week', d(2026, 12, 7)))).toEqual(['2026-12-07', '2026-12-14']); // Monday
    expect(range(periodOf('week', d(2026, 12, 13, 23, 59)))).toEqual(['2026-12-07', '2026-12-14']); // Sunday night
    expect(range(periodOf('week', d(2026, 12, 6)))).toEqual(['2026-11-30', '2026-12-07']); // Sunday
  });

  it('week across the new year belongs to the year of its Monday', () => {
    expect(range(periodOf('week', d(2027, 1, 1)))).toEqual(['2026-12-28', '2027-01-04']);
  });

  it('month, quarter and year: start inclusive, end exclusive, local midnight', () => {
    expect(range(periodOf('month', d(2026, 2, 15)))).toEqual(['2026-02-01', '2026-03-01']);
    expect(range(periodOf('month', d(2026, 12, 31, 23, 0)))).toEqual(['2026-12-01', '2027-01-01']);
    expect(range(periodOf('quarter', d(2026, 5, 20)))).toEqual(['2026-04-01', '2026-07-01']);
    expect(range(periodOf('quarter', d(2026, 12, 1)))).toEqual(['2026-10-01', '2027-01-01']);
    expect(range(periodOf('year', d(2026, 7, 4)))).toEqual(['2026-01-01', '2027-01-01']);
    expect(periodOf('month', d(2026, 3, 10)).start.getHours()).toBe(0);
  });
});

describe('periodDays', () => {
  it('counts whole days, also across a DST change', () => {
    expect(periodDays(periodOf('week', d(2026, 3, 29)))).toBe(7); // 23 Mar – 29 Mar 2026, clocks go forward 29 Mar
    expect(periodDays(periodOf('month', d(2026, 3, 1)))).toBe(31);
    expect(periodDays(periodOf('month', d(2026, 10, 1)))).toBe(31); // clocks go back 25 Oct
    expect(periodDays(periodOf('month', d(2028, 2, 1)))).toBe(29);
    expect(periodDays(periodOf('year', d(2026, 1, 1)))).toBe(365);
  });
});

describe('customPeriod', () => {
  it('takes both days inclusive, drops the time and swaps a backwards range', () => {
    const p = customPeriod(d(2026, 10, 15, 18, 30), d(2026, 11, 20, 9));
    expect(p.unit).toBe('custom');
    expect(range(p)).toEqual(['2026-10-15', '2026-11-21']);
    expect(periodDays(p)).toBe(37);
    expect(range(customPeriod(d(2026, 11, 20), d(2026, 10, 15)))).toEqual(range(p));
    expect(periodDays(customPeriod(d(2026, 12, 6), d(2026, 12, 6)))).toBe(1);
  });
});

describe('shiftPeriod', () => {
  it('moves by whole units, both ways', () => {
    expect(range(shiftPeriod(periodOf('week', d(2026, 12, 6)), -1))).toEqual(['2026-11-23', '2026-11-30']);
    expect(range(shiftPeriod(periodOf('month', d(2026, 1, 31)), 1))).toEqual(['2026-02-01', '2026-03-01']);
    expect(range(shiftPeriod(periodOf('month', d(2026, 1, 10)), -1))).toEqual(['2025-12-01', '2026-01-01']);
    expect(range(shiftPeriod(periodOf('quarter', d(2026, 11, 1)), 1))).toEqual(['2027-01-01', '2027-04-01']);
    expect(range(shiftPeriod(periodOf('year', d(2026, 6, 1)), -2))).toEqual(['2024-01-01', '2025-01-01']);
    expect(range(shiftPeriod(periodOf('month', d(2026, 5, 1)), 0))).toEqual(['2026-05-01', '2026-06-01']);
  });

  it('moves a custom range by its own length', () => {
    const p = customPeriod(d(2026, 10, 15), d(2026, 11, 20));
    const prev = shiftPeriod(p, -1);
    expect(prev.unit).toBe('custom');
    expect(range(prev)).toEqual(['2026-09-08', '2026-10-15']);
    expect(range(shiftPeriod(prev, 1))).toEqual(range(p));
  });

  it('a week moved across DST still starts at local midnight', () => {
    const next = shiftPeriod(periodOf('week', d(2026, 3, 25)), 1);
    expect(range(next)).toEqual(['2026-03-30', '2026-04-06']);
    expect(next.start.getHours()).toBe(0);
  });
});

describe('containsDate / isCurrentPeriod', () => {
  const nov = periodOf('month', d(2026, 11, 10));

  it('includes the start and excludes the end', () => {
    expect(containsDate(nov, d(2026, 11, 1).toISOString())).toBe(true);
    expect(containsDate(nov, d(2026, 11, 30, 23, 59).toISOString())).toBe(true);
    expect(containsDate(nov, d(2026, 12, 1).toISOString())).toBe(false);
    expect(containsDate(nov, d(2026, 10, 31, 23, 59).toISOString())).toBe(false);
  });

  it('isCurrentPeriod compares with now', () => {
    expect(isCurrentPeriod(nov, d(2026, 11, 30, 23, 59))).toBe(true);
    expect(isCurrentPeriod(nov, d(2026, 12, 1))).toBe(false);
  });
});

describe('labels', () => {
  it('periodLabel for every unit', () => {
    expect(periodLabel(periodOf('month', d(2026, 9, 3)))).toBe('September 2026');
    expect(periodLabel(periodOf('quarter', d(2026, 8, 3)))).toBe('Q3 2026');
    expect(periodLabel(periodOf('year', d(2026, 8, 3)))).toBe('2026');
    expect(periodLabel(periodOf('week', d(2026, 12, 9)))).toBe('7 – 13 Dec 2026');
    expect(periodLabel(periodOf('week', d(2026, 12, 2)))).toBe('30 Nov – 6 Dec 2026');
    expect(periodLabel(periodOf('week', d(2027, 1, 1)))).toBe('28 Dec 2026 – 3 Jan 2027');
    expect(periodLabel(customPeriod(d(2026, 9, 8), d(2026, 10, 14)))).toBe('8 Sep – 14 Oct 2026');
    expect(periodLabel(customPeriod(d(2026, 12, 6), d(2026, 12, 6)))).toBe('6 Dec 2026');
  });

  it('previousLabel names the period it compares with', () => {
    expect(previousLabel(periodOf('month', d(2026, 1, 15)))).toBe('vs December');
    expect(previousLabel(periodOf('week', d(2026, 1, 15)))).toBe('vs previous week');
    expect(previousLabel(periodOf('quarter', d(2026, 1, 15)))).toBe('vs Q4 2025');
    expect(previousLabel(periodOf('year', d(2026, 1, 15)))).toBe('vs 2025');
    expect(previousLabel(customPeriod(d(2026, 10, 15), d(2026, 11, 20)))).toBe('vs previous 37 days');
  });

  it('periodNoun', () => {
    expect(periodNoun(periodOf('month'))).toBe('month');
    expect(periodNoun(customPeriod(d(2026, 1, 1), d(2026, 1, 5)))).toBe('period');
  });
});

describe('dayKey', () => {
  it('is the local day, from a Date or an ISO string', () => {
    expect(dayKey(d(2026, 1, 5, 0, 30))).toBe('2026-01-05');
    // 22:30 UTC on 4 Jan is 00:30 on 5 Jan in Kyiv
    expect(dayKey('2026-01-04T22:30:00.000Z')).toBe('2026-01-05');
  });
});

describe('barUnit', () => {
  it('by unit, and by length for a custom range', () => {
    expect(barUnit(periodOf('week'))).toBe('day');
    expect(barUnit(periodOf('month'))).toBe('day');
    expect(barUnit(periodOf('quarter'))).toBe('week');
    expect(barUnit(periodOf('year'))).toBe('month');
    expect(barUnit(customPeriod(d(2026, 1, 1), d(2026, 3, 3)))).toBe('day'); // 62 days
    expect(barUnit(customPeriod(d(2026, 1, 1), d(2026, 3, 4)))).toBe('week'); // 63 days
    expect(barUnit(customPeriod(d(2026, 1, 1), d(2026, 7, 19)))).toBe('week'); // 200 days
    expect(barUnit(customPeriod(d(2026, 1, 1), d(2026, 7, 20)))).toBe('month'); // 201 days
  });
});

describe('periodQuery ↔ periodFromQuery', () => {
  beforeAll(() => jest.useFakeTimers({ now: d(2026, 12, 6, 12) }));
  afterAll(() => jest.useRealTimers());

  const roundTrip = (p: Period) => periodFromQuery(new URLSearchParams(periodQuery(p)));

  it('the current period has no «ago»', () => {
    expect(periodQuery(periodOf('month'))).toBe('unit=month');
    expect(range(roundTrip(periodOf('month'))!)).toEqual(['2026-12-01', '2027-01-01']);
  });

  it('a past period is written as «ago» and read back, also across the year', () => {
    const oct = periodOf('month', d(2026, 10, 1));
    expect(periodQuery(oct)).toBe('unit=month&ago=2');
    expect(range(roundTrip(oct)!)).toEqual(range(oct));
    const lastYearWeek = periodOf('week', d(2025, 12, 31));
    expect(range(roundTrip(lastYearWeek)!)).toEqual(range(lastYearWeek));
    const q = periodOf('quarter', d(2025, 2, 1));
    expect(periodQuery(q)).toBe('unit=quarter&ago=7');
    expect(range(roundTrip(q)!)).toEqual(range(q));
  });

  it('a custom range keeps its From and To days', () => {
    const p = customPeriod(d(2026, 10, 15), d(2026, 11, 20));
    expect(periodQuery(p)).toBe('unit=custom&from=2026-10-15&to=2026-11-20');
    const back = roundTrip(p)!;
    expect(back.unit).toBe('custom');
    expect(range(back)).toEqual(range(p));
  });

  it('returns null for a query without a valid period', () => {
    expect(periodFromQuery(new URLSearchParams(''))).toBeNull();
    expect(periodFromQuery(new URLSearchParams('unit=decade'))).toBeNull();
    expect(periodFromQuery(new URLSearchParams('unit=custom&from=15.10.2026&to=2026-11-20'))).toBeNull();
  });

  it('a bad «ago» falls back to the current period', () => {
    expect(range(periodFromQuery(new URLSearchParams('unit=month&ago=abc'))!)).toEqual(['2026-12-01', '2027-01-01']);
  });
});
