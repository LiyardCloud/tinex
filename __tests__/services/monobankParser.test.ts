import { parseMonobankCSV, parseMonobankText } from '@/shared/services/monobankParser';

// Synthetic statements in the Monobank CSV export format (English header); no real data.
const HEADER =
  '"Date and time",Description,MCC,"Card currency amount, (UAH)","Operation amount","Operation currency","Exchange rate","Commission, (UAH)","Cashback amount, (UAH)",Balance';

const CSV = [
  HEADER,
  '"04.11.2025 17:15:38","Silpo",5411,-318.94,-318.94,UAH,—,0,—,9681.06',
  '"03.11.2025 09:05:00","Transfer from Olena K.",4829,1500.00,1500.00,UAH,—,0,—,10000.00',
  '"bad date","Broken",5411,-1,-1,UAH,—,0,—,0',
].join('\n');

const csv = (...rows: string[]) => [HEADER, ...rows].join('\n');
const parse = (text: string) => parseMonobankText(text).transactions;

describe('Monobank CSV parser', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('reads rows: local date-time, absolute amount, kind from the sign, a stable hash', () => {
    const transactions = parse(`﻿${CSV}`);
    expect(transactions).toHaveLength(2);
    expect(transactions[0]).toMatchObject({ description: 'Silpo', amount: 318.94, type: 'expense', currency: 'UAH' });
    expect(transactions[0].date).toEqual(new Date(2025, 10, 4, 17, 15, 38));
    expect(transactions[1]).toMatchObject({ description: 'Transfer from Olena K.', amount: 1500, type: 'income' });
    expect(parse(CSV)[0].hash).toBe(transactions[0].hash);
  });

  it('parseMonobankCSV reads a File the same way', async () => {
    const file = new File([CSV], 'statement.csv', { type: 'text/csv' });
    const { transactions } = await parseMonobankCSV(file);
    expect(transactions.map((t) => t.description)).toEqual(['Silpo', 'Transfer from Olena K.']);
  });

  it('takes the card-currency amount (UAH) when the operation was in another currency', () => {
    const [t] = parse(csv('"01.12.2025 10:00:00","Steam",5816,-4150.00,-100.00,USD,41.5,0,—,5850.00'));
    expect(t).toMatchObject({ amount: 4150, currency: 'UAH', type: 'expense' });
  });

  it('ignores the commission and cashback columns: the amount is the card column as written', () => {
    const [t] = parse(csv('"01.12.2025 10:00:00","ATM",6011,-509.94,-500.00,UAH,—,9.94,—,1000.00'));
    expect(t.amount).toBe(509.94);
    const [c] = parse(csv('"01.12.2025 11:00:00","Cafe",5812,-200.00,-200.00,UAH,—,0,4.00,800.00'));
    expect(c.amount).toBe(200);
  });

  it('keeps cents exactly and reads a whole or a «+» signed amount', () => {
    const rows = parse(csv('"01.12.2025 10:00:00","A",1,-0.01,-0.01,UAH,—,0,—,1', '"01.12.2025 10:01:00","B",1,25000,25000,UAH,—,0,—,1'));
    expect(rows.map((t) => [t.amount, t.type])).toEqual([
      [0.01, 'expense'],
      [25000, 'income'],
    ]);
    expect(parse(csv('"01.12.2025 10:02:00","C",1,+1500.00,1500.00,UAH,—,0,—,1'))[0]).toMatchObject({ amount: 1500, type: 'income' });
  });

  it('reads the time to the second and keeps midnight and the last second of the year', () => {
    const rows = parse(csv('"01.01.2026 00:00:00","A",1,-1,-1,UAH,—,0,—,1', '"31.12.2025 23:59:59","B",1,-1,-1,UAH,—,0,—,1'));
    expect(rows[0].date).toEqual(new Date(2026, 0, 1, 0, 0, 0));
    expect(rows[1].date).toEqual(new Date(2025, 11, 31, 23, 59, 59));
  });

  it('skips a row whose date does not exist or has the wrong shape', () => {
    const rows = parse(
      csv(
        '"31.02.2025 10:00:00","Feb 31",1,-1,-1,UAH,—,0,—,1',
        '"2025-12-01 10:00:00","ISO date",1,-1,-1,UAH,—,0,—,1',
        '"01.12.2025 10:00","No seconds",1,-1,-1,UAH,—,0,—,1',
        '"01.12.2025 10:00:00","Good",1,-1,-1,UAH,—,0,—,1',
      ),
    );
    expect(rows.map((t) => t.description)).toEqual(['Good']);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('skips a row whose amount is not a plain number instead of importing a wrong sum', () => {
    const rows = parse(
      csv(
        '"01.12.2025 10:00:00","Comma decimal",1,"-1 234,50",-1234.5,UAH,—,0,—,1',
        '"01.12.2025 10:01:00","Text",1,abc,-1,UAH,—,0,—,1',
        '"01.12.2025 10:02:00","Good",1,-1234.50,-1234.50,UAH,—,0,—,1',
      ),
    );
    expect(rows.map((t) => [t.description, t.amount])).toEqual([['Good', 1234.5]]);
  });

  it('skips rows without a date, description or amount, and blank lines', () => {
    const rows = parse(
      csv(
        '',
        '"","No date",1,-1,-1,UAH,—,0,—,1',
        '"01.12.2025 10:00:00","",1,-1,-1,UAH,—,0,—,1',
        '"01.12.2025 10:00:00","No amount",1,,-1,UAH,—,0,—,1',
        '"01.12.2025 10:00:00","Good",1,-1,-1,UAH,—,0,—,1',
        '',
      ),
    );
    expect(rows.map((t) => t.description)).toEqual(['Good']);
  });

  it('reads quoted descriptions with commas and quotes, trims spaces, handles CRLF', () => {
    const rows = parse(
      [HEADER, '"01.12.2025 10:00:00","Café, ""Kyiv""",5812,-1,-1,UAH,—,0,—,1', '"01.12.2025 11:00:00","  Padded  ",5812,-2,-2,UAH,—,0,—,1'].join('\r\n'),
    );
    expect(rows.map((t) => t.description)).toEqual(['Café, "Kyiv"', 'Padded']);
  });

  it('reads a semicolon-separated export (delimiter detected)', () => {
    const header = HEADER.replace(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g, ';');
    const [t] = parse(`${header}\n"01.12.2025 10:00:00";"Semicolon";1;-10.5;-10.5;UAH;—;0;—;1`);
    expect(t).toMatchObject({ description: 'Semicolon', amount: 10.5, type: 'expense' });
  });

  it('returns no rows for a file without the Monobank header', () => {
    expect(parse('Date,Amount\n2025-12-01,-1')).toEqual([]);
    expect(parse('')).toEqual([]);
  });

  describe('hash (duplicate detection on re-import)', () => {
    const row = (time: string, desc = 'Silpo', amount = '-318.94') => `"04.11.2025 ${time}","${desc}",5411,${amount},${amount},UAH,—,0,—,1`;
    const hashOf = (r: string) => parse(csv(r))[0].hash;

    it('is the same for the same row in another file', () => {
      expect(hashOf(row('17:15:38'))).toBe(parse(`﻿${csv(row('17:15:38'))}\n`)[0].hash);
    });

    it('changes with the minute, the description or the amount', () => {
      const base = hashOf(row('17:15:38'));
      expect(hashOf(row('17:16:38'))).not.toBe(base);
      expect(hashOf(row('17:15:38', 'ATB'))).not.toBe(base);
      expect(hashOf(row('17:15:38', 'Silpo', '-318.95'))).not.toBe(base);
    });

    it('ignores the seconds and the sign (two same purchases in one minute share it)', () => {
      const base = hashOf(row('17:15:38'));
      expect(hashOf(row('17:15:02'))).toBe(base);
      expect(hashOf(row('17:15:38', 'Silpo', '318.94'))).toBe(base);
    });
  });
});
