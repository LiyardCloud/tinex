import { byUsage, categoryForName, usageCounts } from '@/modules/transactions/form-logic';

/** TNX-124: the Add form picks the category from the name and puts the most used accounts and categories first. */
const now = new Date(2026, 11, 15, 12, 0, 0);
const day = (n: number) => new Date(now.getTime() - n * 86_400_000);
const tx = (description: string, categoryId: string, date = day(1), extra: { type?: string; merchantName?: string; accountId?: string } = {}) => ({
  type: 'expense',
  accountId: 'mono',
  description,
  categoryId,
  date,
  ...extra,
});
const CATS = [
  { id: 'food', name: 'Groceries' },
  { id: 'cafe', name: 'Кафе' },
  { id: 'taxi', name: 'Taxi' },
];

describe('categoryForName', () => {
  const history = [tx('Сільпо', 'food'), tx('Сільпо', 'food'), tx('сільпо ', 'cafe', day(0)), tx('Uklon', 'taxi'), tx('Зарплата', 'food', day(1), { type: 'income' })];

  it('the category past entries with the same name used most, case and spaces aside', () => {
    expect(categoryForName(history, CATS, '  СІЛЬПО ', 'expense')).toBe('food');
  });

  it('a tie goes to the most recent', () => {
    const tie = [tx('Ашан', 'food', day(5)), tx('Ашан', 'cafe', day(2))];
    expect(categoryForName(tie, CATS, 'Ашан', 'expense')).toBe('cafe');
  });

  it('statement names count, as on import', () => {
    expect(categoryForName([tx('Coffee', 'cafe', day(1), { merchantName: 'AROMA KAVA' })], CATS, 'aroma kava', 'expense')).toBe('cafe');
  });

  it('a category named like the entry, whole name or one of its words', () => {
    expect(categoryForName([], CATS, 'taxi', 'expense')).toBe('taxi');
    expect(categoryForName([], CATS, 'Кафе Пузата хата', 'expense')).toBe('cafe');
  });

  it('a name being typed: past names that start with it', () => {
    expect(categoryForName(history, CATS, 'Сіл', 'expense')).toBe('food');
    expect(categoryForName(history, CATS, 'Ukl', 'expense')).toBe('taxi');
  });

  it('nothing under 3 letters, for a new name, or from the other kind or other categories', () => {
    expect(categoryForName(history, CATS, 'Сі', 'expense')).toBeNull();
    expect(categoryForName(history, CATS, 'Нова кав’ярня', 'expense')).toBeNull();
    expect(categoryForName(history, CATS, 'Зарплата', 'expense')).toBeNull();
    expect(categoryForName(history, [{ id: 'taxi', name: 'Taxi' }], 'Сільпо', 'expense')).toBeNull();
  });
});

describe('usage order', () => {
  const list = [
    tx('a', 'food', day(1), { accountId: 'cash' }),
    tx('b', 'taxi', day(2), { accountId: 'cash' }),
    tx('c', 'taxi', day(3), { accountId: 'mono' }),
    tx('d', 'cafe', day(40), { accountId: 'usd' }),
    tx('e', 'cafe', day(41), { accountId: 'usd' }),
    tx('f', 'cafe', new Date(now.getTime() + 86_400_000), { accountId: 'usd' }),
  ];

  it('counts the last 30 days only, nothing in the future', () => {
    const counts = usageCounts(list, now);
    expect(counts.get('cash')).toBe(2);
    expect(counts.get('taxi')).toBe(2);
    expect(counts.get('usd')).toBeUndefined();
    expect(counts.get('cafe')).toBeUndefined();
  });

  it('most used first, equal ones keep their order', () => {
    const counts = usageCounts(list, now);
    const accounts = [{ id: 'usd' }, { id: 'mono' }, { id: 'cash' }, { id: 'pb' }];
    expect(byUsage(accounts, counts).map((a) => a.id)).toEqual(['cash', 'mono', 'usd', 'pb']);
    const cats = CATS.map((c) => ({ id: c.id }));
    expect(byUsage(cats, counts).map((c) => c.id)).toEqual(['taxi', 'food', 'cafe']);
  });
});
