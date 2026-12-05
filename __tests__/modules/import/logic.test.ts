import {
  buildReviewRows,
  categoryFromHistory,
  editRow,
  groupByDay,
  guessAccount,
  importLabel,
  isIncluded,
  normName,
  type ParsedRow,
  reviewTotals,
  sniffStatement,
  statementPeriod,
} from '@/modules/import/logic';

const MONO_HEADER =
  '"Date and time",Description,MCC,"Card currency amount, (UAH)","Operation amount","Operation currency","Exchange rate","Commission, (UAH)","Cashback amount, (UAH)",Balance';

describe('sniffStatement', () => {
  it('finds a Monobank CSV by its header, with or without a BOM', () => {
    expect(sniffStatement(`${MONO_HEADER}\n"04.11.2025 17:15:38","Silpo",5411,-318.94,-318.94,UAH,—,0,—,100`)).toBe('monobank-csv');
    expect(sniffStatement(`﻿${MONO_HEADER}\r\n`)).toBe('monobank-csv');
  });
  it('finds a PDF by its magic bytes, not by name', () => {
    expect(sniffStatement('%PDF-1.7\n%âãÏÓ')).toBe('pdf');
  });
  it('anything else is an unknown format', () => {
    expect(sniffStatement('!Type:Bank\nD01/02/2025\nT-12.00')).toBeNull(); // QIF
    expect(sniffStatement('date,amount\n2025-01-01,12')).toBeNull(); // another bank's CSV
    expect(sniffStatement('')).toBeNull();
  });
});

describe('guessAccount', () => {
  const acc = (id: string, name: string, currency: string, isDefault = false, archived = false) => ({ id, name, currency: currency as 'UAH', isDefault, archived });
  it('an account named after the bank wins, the statement currency first', () => {
    const list = [acc('d', 'Cash', 'UAH', true), acc('m1', 'Mono USD', 'USD'), acc('m2', 'MonoBank black', 'UAH')];
    expect(guessAccount(list, 'monobank', 'UAH')).toBe('m2');
    expect(guessAccount([acc('p', 'Privat card', 'EUR'), acc('d', 'Main', 'UAH', true)], 'privat', 'UAH')).toBe('p');
  });
  it('else the default account in the statement currency, else any in it, else the default', () => {
    expect(guessAccount([acc('a', 'Wallet', 'UAH'), acc('d', 'Main', 'UAH', true)], 'monobank', 'UAH')).toBe('d');
    expect(guessAccount([acc('d', 'Main', 'EUR', true), acc('a', 'Wallet', 'UAH')], 'monobank', 'UAH')).toBe('a');
    expect(guessAccount([acc('x', 'Wallet', 'EUR'), acc('d', 'Main', 'USD', true)], 'privat', 'UAH')).toBe('d');
  });
  it('archived accounts are never picked; none left gives ""', () => {
    expect(guessAccount([acc('m', 'Mono', 'UAH', false, true), acc('w', 'Wallet', 'UAH')], 'monobank', 'UAH')).toBe('w');
    expect(guessAccount([acc('m', 'Mono', 'UAH', false, true)], 'monobank', 'UAH')).toBe('');
  });
});

describe('categoryFromHistory', () => {
  const cats = [
    { id: 'food', name: 'Food', type: 'expense' as const },
    { id: 'cafe', name: 'Cafe', type: 'expense' as const },
    { id: 'salary', name: 'Salary', type: 'income' as const },
    { id: 'tout', name: 'Transfer Out', type: 'expense' as const },
  ];
  const tx = (description: string, categoryId: string, date: string, type = 'expense', merchantName?: string) => ({ description, categoryId, date, type, merchantName });

  it('the category used most often for the same name and kind', () => {
    const history = [tx('Silpo', 'food', '2025-01-01'), tx(' silpo ', 'food', '2025-01-02'), tx('SILPO', 'cafe', '2025-03-01')];
    expect(categoryFromHistory(history, cats, 'Silpo', 'expense')).toBe('food');
  });
  it('a tie goes to the most recent', () => {
    const history = [tx('Aroma Kava', 'food', '2025-01-01'), tx('Aroma Kava', 'cafe', '2025-02-01')];
    expect(categoryFromHistory(history, cats, 'aroma  kava', 'expense')).toBe('cafe');
  });
  it('matches the statement name of a renamed import (merchantName)', () => {
    expect(categoryFromHistory([tx('Barber', 'cafe', '2025-01-01', 'expense', 'LIQPAY*FOP Ivanenko')], cats, 'LIQPAY*FOP Ivanenko', 'expense')).toBe('cafe');
  });
  it('other kind, transfer and deleted categories never count; a new name gives null', () => {
    const history = [tx('Olena', 'salary', '2025-01-01', 'income'), tx('Olena', 'tout', '2025-01-02'), tx('Olena', 'gone', '2025-01-03')];
    expect(categoryFromHistory(history, cats, 'Olena', 'expense')).toBeNull();
    expect(categoryFromHistory(history, cats, 'Olena', 'income')).toBe('salary');
    expect(categoryFromHistory(history, cats, 'Glovo', 'expense')).toBeNull();
  });
});

describe('review', () => {
  const parsed: ParsedRow[] = [
    { date: new Date(2025, 10, 3, 9, 5), description: 'Silpo', amount: 120.5, currency: 'UAH', type: 'expense', hash: 'h1' },
    { date: new Date(2025, 10, 4, 18, 0), description: 'Glovo', amount: 386, currency: 'UAH', type: 'expense', hash: 'h2' },
    { date: new Date(2025, 10, 4, 12, 0), description: 'Cashback', amount: 18.2, currency: 'UAH', type: 'income', hash: 'h3' },
    { date: new Date(2025, 10, 1, 8, 0), description: 'Kyivstar', amount: 300, currency: 'UAH', type: 'expense', hash: 'h4' },
  ];
  const history = {
    transactions: [{ description: 'Silpo', categoryId: 'food', date: '2025-10-01', type: 'expense' }],
    categories: [{ id: 'food', name: 'Food', type: 'expense' as const }],
  };
  const rows = buildReviewRows(parsed, { h4: 'tx-old' }, history);

  it('rows newest first, duplicates marked, known names get their category as Auto', () => {
    expect(rows.map((r) => r.name)).toEqual(['Glovo', 'Cashback', 'Silpo', 'Kyivstar']);
    expect(rows.find((r) => r.name === 'Kyivstar')?.duplicateOf).toBe('tx-old');
    expect(rows.find((r) => r.name === 'Glovo')?.duplicateOf).toBeUndefined();
    expect(rows.find((r) => r.name === 'Silpo')).toMatchObject({ categoryId: 'food', auto: true, original: 'Silpo' });
    expect(rows.find((r) => r.name === 'Glovo')).toMatchObject({ categoryId: null, auto: false });
  });

  it('new rows are in and duplicates out until ticked by hand', () => {
    const dup = rows.find((r) => r.duplicateOf !== undefined)!;
    expect(isIncluded(dup, {})).toBe(false);
    expect(isIncluded(dup, { [dup.key]: true })).toBe(true);
    expect(isIncluded(rows[0], { [rows[0].key]: false })).toBe(false);
  });

  it('totals: Spent / Income of the chosen rows and how many still need a category', () => {
    const t = reviewTotals(rows, {});
    expect(t.chosen).toHaveLength(3);
    expect(t.fresh).toHaveLength(3);
    expect(t.old).toHaveLength(1);
    expect(t.spent).toBe(506.5);
    expect(t.income).toBe(18.2);
    expect(t.missing).toBe(2);
    expect(importLabel(t)).toBe('Pick 2 categories first');
    const dup = t.old[0];
    const withDup = reviewTotals(rows, { [dup.key]: true });
    expect(withDup.spent).toBe(806.5);
    expect(withDup.missing).toBe(3);
  });

  it('import label: blocked, ready, empty', () => {
    expect(importLabel({ missing: 1, chosen: rows })).toBe('Pick 1 category first');
    expect(importLabel({ missing: 0, chosen: rows.slice(0, 1) })).toBe('Import 1 transaction');
    expect(importLabel({ missing: 0, chosen: rows })).toBe('Import 4 transactions');
    expect(importLabel({ missing: 0, chosen: [] })).toBe('Nothing selected');
  });

  it('period covers the whole statement; days are local calendar days', () => {
    const p = statementPeriod(rows)!;
    expect(p.from).toEqual(new Date(2025, 10, 1, 8, 0));
    expect(p.to).toEqual(new Date(2025, 10, 4, 18, 0));
    expect(statementPeriod([])).toBeNull();
    expect(groupByDay(rows).map((d) => [d.key, d.rows.length])).toEqual([
      ['2025-11-04', 2],
      ['2025-11-03', 1],
      ['2025-11-01', 1],
    ]);
  });

  it('an edit sets name, kind and category, keeps the statement name, and is no longer Auto', () => {
    const silpo = rows.find((r) => r.name === 'Silpo')!;
    expect(editRow(silpo, { name: '  Groceries ', kind: 'income', categoryId: 'salary' })).toMatchObject({
      name: 'Groceries',
      original: 'Silpo',
      kind: 'income',
      categoryId: 'salary',
      auto: false,
    });
    expect(editRow(silpo, { name: '  ', kind: 'expense', categoryId: 'food' }).name).toBe('Silpo');
  });

  it('normName folds case and spaces', () => {
    expect(normName('  SILPO   Kyiv ')).toBe('silpo kyiv');
  });
});
