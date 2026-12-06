import { dateFmt } from '@/lib/date-format';

const d = (y: number, m: number, day: number, h = 0, min = 0) => new Date(y, m - 1, day, h, min);

describe('dateFmt', () => {
  it('writes September as «Sep» like every other short month', () => {
    const short = dateFmt({ day: 'numeric', month: 'short', year: 'numeric' });
    expect(short.format(d(2026, 9, 8))).toBe('8 Sep 2026');
    expect(short.format(d(2026, 6, 1))).toBe('1 Jun 2026');
    expect(dateFmt({ month: 'short' }).format(d(2026, 9, 1))).toBe('Sep');
  });

  it('does not touch the long month name', () => {
    expect(dateFmt({ month: 'long', year: 'numeric' }).format(d(2026, 9, 1))).toBe('September 2026');
    expect(dateFmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(d(2026, 12, 5))).toBe('5 December 2026');
  });

  it('uses en-GB order: day before month, 24-hour time', () => {
    expect(dateFmt({ day: '2-digit', month: '2-digit', year: 'numeric' }).format(d(2026, 3, 4))).toBe('04/03/2026');
    expect(dateFmt({ hour: '2-digit', minute: '2-digit' }).format(d(2026, 3, 4, 18, 5))).toBe('18:05');
    expect(dateFmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(d(2026, 12, 6))).toBe('Sun 6 Dec');
  });

  it('accepts a timestamp as well as a Date', () => {
    const date = d(2026, 9, 8);
    const f = dateFmt({ day: 'numeric', month: 'short' });
    expect(f.format(date.getTime())).toBe(f.format(date));
  });
});
