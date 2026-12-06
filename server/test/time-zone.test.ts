import { customPeriod, periodOf, shiftPeriod, type PeriodUnit } from '@/lib/period';
import { previousSpan } from '@/modules/finance';
import { localDay, previousCut, validTimeZone, zonedMidnight, zonedPeriod, zonedRange } from '../src/v1/time-zone';

/**
 * Periods in a zone = the app's periods on a device in that zone. The tests run in Europe/Kyiv
 * (scripts/test-server.mjs), so lib/period here is the app on a phone in Kyiv.
 */
const KYIV = 'Europe/Kyiv';
const same = (a: { start: Date; end: Date }, b: { start: Date; end: Date }) => [a.start.toISOString(), a.end.toISOString(), b.start.toISOString(), b.end.toISOString()];

describe('time zone periods', () => {
  it('runs in Kyiv', () => {
    expect(['Europe/Kyiv', 'Europe/Kiev']).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('match lib/period in Kyiv for every unit, shift and DST month', () => {
    const anchors = [new Date(2026, 11, 5, 12), new Date(2026, 2, 29, 3, 30), new Date(2026, 9, 25, 2, 30), new Date(2027, 0, 1, 0, 0), new Date(2026, 11, 31, 23, 59), new Date(2026, 5, 15)];
    for (const a of anchors) {
      for (const unit of ['week', 'month', 'quarter', 'year'] as PeriodUnit[]) {
        for (const n of [0, -1, -13, 2]) {
          const [x1, x2, y1, y2] = same(zonedPeriod(KYIV, unit, a, n), shiftPeriod(periodOf(unit, a), n));
          expect([unit, n, x1, x2]).toEqual([unit, n, y1, y2]);
        }
      }
    }
  });

  it('custom ranges and their shifts match customPeriod', () => {
    const [x1, x2, y1, y2] = same(zonedRange(KYIV, '2026-03-28', '2026-03-30'), customPeriod(new Date(2026, 2, 28), new Date(2026, 2, 30)));
    expect([x1, x2]).toEqual([y1, y2]);
    const back = same(zonedRange(KYIV, '2026-12-01', '2026-12-10', -1), shiftPeriod(customPeriod(new Date(2026, 11, 1), new Date(2026, 11, 10)), -1));
    expect(back.slice(0, 2)).toEqual(back.slice(2));
    // Given backwards: swapped, as customPeriod does.
    expect(zonedRange(KYIV, '2026-12-10', '2026-12-01').start.toISOString()).toBe(zonedRange(KYIV, '2026-12-01', '2026-12-10').start.toISOString());
  });

  it('the previous period is cut at the same point while the period runs (previousSpan)', () => {
    const now = new Date(2026, 11, 5, 12);
    const p = zonedPeriod(KYIV, 'month', now);
    const mine = previousCut(p, zonedPeriod(KYIV, 'month', now, -1), now);
    const app = previousSpan(periodOf('month', now), now);
    expect([mine.start.toISOString(), mine.end.toISOString()]).toEqual([app.start.toISOString(), app.end.toISOString()]);
  });

  it('other zones: midnight, days and DST', () => {
    expect(zonedMidnight('UTC', 2026, 11, 1).toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(zonedMidnight('America/New_York', 2026, 11, 1).toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(zonedMidnight('America/New_York', 2026, 6, 1).toISOString()).toBe('2026-07-01T04:00:00.000Z');
    expect(zonedMidnight('Asia/Kolkata', 2026, 0, 1).toISOString()).toBe('2025-12-31T18:30:00.000Z');
    // Kyiv switches to summer time on 29 March 2026 at 03:00: the month still starts and ends at local midnight.
    const march = zonedPeriod(KYIV, 'month', new Date('2026-03-15T12:00:00Z'));
    expect([march.start.toISOString(), march.end.toISOString()]).toEqual(['2026-02-28T22:00:00.000Z', '2026-03-31T21:00:00.000Z']);
    expect(localDay('UTC', new Date('2026-11-30T23:30:00Z'))).toBe('2026-11-30');
    expect(localDay(KYIV, new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
    expect(validTimeZone('Europe/Kyiv')).toBe(true);
    expect(validTimeZone('Mars/Base')).toBe(false);
    expect(validTimeZone('')).toBe(false);
  });
});
