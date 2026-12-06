import { inDays, shortDate } from '@/lib/date-format';
import { plural } from '@/lib/utils';

const d = (y: number, m: number, day: number, h = 0) => new Date(y, m - 1, day, h);

describe('shared helpers', () => {
  it('inDays counts calendar days, not 24-hour spans', () => {
    const now = d(2026, 12, 6, 23);
    expect(inDays(d(2026, 12, 6, 1), now)).toBe('today');
    expect(inDays(d(2026, 12, 1), now)).toBe('today');
    expect(inDays(d(2026, 12, 7, 0), now)).toBe('tomorrow');
    expect(inDays(d(2026, 12, 11), now)).toBe('in 5 days');
    expect(inDays(d(2027, 4, 1), d(2027, 3, 28, 12))).toBe('in 4 days'); // across the DST change
  });

  it('shortDate is day and short month', () => {
    expect(shortDate(d(2026, 9, 8))).toBe('8 Sep');
    expect(shortDate(d(2026, 12, 25))).toBe('25 Dec');
  });

  it('plural adds an «s» except for one', () => {
    expect(plural(1, 'account')).toBe('1 account');
    expect(plural(0, 'account')).toBe('0 accounts');
    expect(plural(12, 'transaction')).toBe('12 transactions');
  });
});
