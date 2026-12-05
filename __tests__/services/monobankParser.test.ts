import { parseMonobankCSV, parseMonobankText } from '@/shared/services/monobankParser';

// Synthetic statement in the Monobank CSV export format (English header); no real data.
const CSV = [
  '"Date and time",Description,MCC,"Card currency amount, (UAH)","Operation amount","Operation currency","Exchange rate","Commission, (UAH)","Cashback amount, (UAH)",Balance',
  '"04.11.2025 17:15:38","Silpo",5411,-318.94,-318.94,UAH,—,0,—,9681.06',
  '"03.11.2025 09:05:00","Transfer from Olena K.",4829,1500.00,1500.00,UAH,—,0,—,10000.00',
  '"bad date","Broken",5411,-1,-1,UAH,—,0,—,0',
].join('\n');

describe('Monobank CSV parser', () => {
  beforeAll(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterAll(() => jest.restoreAllMocks());

  it('reads rows: local date-time, absolute amount, kind from the sign, a stable hash', () => {
    const { transactions } = parseMonobankText(`﻿${CSV}`);
    expect(transactions).toHaveLength(2);
    expect(transactions[0]).toMatchObject({ description: 'Silpo', amount: 318.94, type: 'expense', currency: 'UAH' });
    expect(transactions[0].date).toEqual(new Date(2025, 10, 4, 17, 15, 38));
    expect(transactions[1]).toMatchObject({ description: 'Transfer from Olena K.', amount: 1500, type: 'income' });
    expect(parseMonobankText(CSV).transactions[0].hash).toBe(transactions[0].hash);
  });

  it('parseMonobankCSV reads a File the same way', async () => {
    const file = new File([CSV], 'statement.csv', { type: 'text/csv' });
    const { transactions } = await parseMonobankCSV(file);
    expect(transactions.map((t) => t.description)).toEqual(['Silpo', 'Transfer from Olena K.']);
  });
});
