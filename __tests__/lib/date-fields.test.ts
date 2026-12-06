import { formatDay, parseDay, parseTime } from '@/lib/date-format';

/** TNX-126: date fields write and read a day in the format from Settings, times in 24 hours. */
describe('formatDay', () => {
  it('each format, DD.MM.YYYY by default', () => {
    expect(formatDay('2026-12-06')).toBe('06.12.2026');
    expect(formatDay('2026-12-06', 'dmy')).toBe('06.12.2026');
    expect(formatDay('2026-12-06', 'mdy')).toBe('12/06/2026');
    expect(formatDay('2026-12-06', 'ymd')).toBe('2026-12-06');
    expect(formatDay('')).toBe('');
  });
});

describe('parseDay', () => {
  it('day first, any separator, short day and month, two-digit year', () => {
    expect(parseDay('06.12.2026', 'dmy')).toBe('2026-12-06');
    expect(parseDay('6/12/26', 'dmy')).toBe('2026-12-06');
    expect(parseDay(' 6 12 2026 ', 'dmy')).toBe('2026-12-06');
    expect(parseDay('6-12', 'dmy', 2027)).toBe('2027-12-06');
  });

  it('month first', () => {
    expect(parseDay('12/06/2026', 'mdy')).toBe('2026-12-06');
    expect(parseDay('12.6', 'mdy', 2026)).toBe('2026-12-06');
  });

  it('year first, and a four-digit first part is always the year', () => {
    expect(parseDay('2026-12-06', 'ymd')).toBe('2026-12-06');
    expect(parseDay('2026.12.6', 'dmy')).toBe('2026-12-06');
    expect(parseDay('26-12-06', 'ymd')).toBe('2026-12-06');
    expect(parseDay('12-06', 'ymd', 2026)).toBe('2026-12-06');
  });

  it('not a real day', () => {
    expect(parseDay('31.02.2026', 'dmy')).toBeNull();
    expect(parseDay('12/31/2026', 'dmy')).toBeNull();
    expect(parseDay('13.13.2026', 'dmy')).toBeNull();
    expect(parseDay('6', 'dmy')).toBeNull();
    expect(parseDay('abc', 'dmy')).toBeNull();
    expect(parseDay('06.31', 'ymd')).toBeNull();
    // A year typed halfway is not a day yet.
    expect(parseDay('1.12.2', 'dmy')).toBeNull();
    expect(parseDay('1.12.202', 'dmy')).toBeNull();
    expect(parseDay('29.02.2028', 'dmy')).toBe('2028-02-29');
  });
});

describe('parseTime', () => {
  it('24 hours, separators or digits only', () => {
    expect(parseTime('9:30')).toBe('09:30');
    expect(parseTime('21.05')).toBe('21:05');
    expect(parseTime('0930')).toBe('09:30');
    expect(parseTime('930')).toBe('09:30');
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('23:59')).toBe('23:59');
  });

  it('not a time', () => {
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('9:60')).toBeNull();
    expect(parseTime('9pm')).toBeNull();
    expect(parseTime('')).toBeNull();
  });
});
