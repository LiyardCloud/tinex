import { parseBankNotification, parseMoney, timeOnDay } from '../src/bank/parse';

/**
 * TNX-131: the parsers on notifications shaped as the collected samples (amounts, balances and the card changed).
 * Kyiv is UTC+2 in December.
 */
const TZ = 'Europe/Kyiv';
const at = (iso: string) => new Date(iso);
const parse = (source: string, title: string, text: string, received = at('2026-12-05T15:21:08Z')) => parseBankNotification({ source, title, text }, received, TZ);

describe('Privat24', () => {
  it('a purchase: amount, bank category, merchant, card, time of that day, balance', () => {
    expect(parse('Privat24', '', '-680.98₴ Супермаркети та продукти. АТБ\n4*12 17:20\nБал. 10 089.34₴')).toEqual({
      source: 'privat24',
      status: 'transaction',
      tx: { kind: 'expense', amount: 680.98, currency: 'UAH', bankCategory: 'Супермаркети та продукти', description: 'АТБ', card: '4*12', date: at('2026-12-05T15:20:00Z'), balance: 10089.34 },
    });
  });

  it('thousands with a space, merchant with a comma, a fee line, a line after the balance', () => {
    const a = parse('Privat24', '', '-1 273.29₴ Супермаркети та продукти. MAHAZYN 529, NOVOUKRAYINKA\n4*12 14:44\nБал. 4 566.52₴');
    expect(a.status === 'transaction' && [a.tx.amount, a.tx.description]).toEqual([1273.29, 'MAHAZYN 529, NOVOUKRAYINKA']);
    const fee = parse('Privat24', '', '-164₴ Поповнення мобільного: +380000000000\n4*12 17:11\nКомісія 4₴\nБал. 2 655.82₴');
    expect(fee.status === 'transaction' && [fee.tx.amount, fee.tx.description, fee.tx.bankCategory, fee.tx.balance]).toEqual([164, 'Поповнення мобільного', 'Поповнення мобільного', 2655.82]);
    const cafe = parse('Privat24', '', '-58₴ Ресторани, кафе, бари. Велмарт\n4*12 10:36\nБал. 4 018.52₴\nАктивуйте кешбек 😏');
    expect(cafe.status === 'transaction' && cafe.tx.description).toBe('Велмарт');
  });

  it('an operation without a category: the whole text is the name; income with a plus', () => {
    const auto = parse('Privat24', '', '-301₴ Автоплатіж на рахунок юридичної особи\n4*12 03:15\nБал. 4 265.52₴', at('2026-11-30T06:07:54Z'));
    expect(auto.status === 'transaction' && [auto.tx.description, auto.tx.date.toISOString()]).toEqual(['Автоплатіж на рахунок юридичної особи', '2026-11-30T01:15:00.000Z']);
    const income = parse('Privat24', '', '+5 000₴ Зарахування переказу. Іван І.\n4*12 12:00\nБал. 9 000₴', at('2026-12-01T10:00:30Z'));
    expect(income.status === 'transaction' && [income.tx.kind, income.tx.amount]).toEqual(['income', 5000]);
  });

  it('a time later than the notification is the day before', () => {
    expect(timeOnDay(TZ, at('2026-12-05T22:01:00Z'), 23, 59).toISOString()).toBe('2026-12-05T21:59:00.000Z'); // 00:01 on the 6th → 23:59 on the 5th
    expect(timeOnDay(TZ, at('2026-12-05T15:21:00Z'), 17, 22).toISOString()).toBe('2026-12-05T15:22:00.000Z'); // a minute ahead: same day
  });

  it('declined payments and other messages add nothing', () => {
    expect(parse('Privat24', '', 'Відмова.  Перевищено інтернет-ліміт. Збільште ліміт у Приват24 меню «Налаштування картки». NovaPay -2 574.75₴ 4*12 14:14')).toEqual({ source: 'privat24', status: 'ignored', reason: 'declined' });
    expect(parse('Privat24', '', 'Ще один рівень захисту від шахраїв')).toMatchObject({ status: 'ignored', reason: 'not_a_transaction' });
  });
});

describe('monobank', () => {
  it('a purchase: emoji + amount in the title, merchant and balance in the text', () => {
    expect(parse('monobank', '🚕 232.14₴', 'LIQPAY*VPI-SERVIS tick\nБаланс 1 606.26₴ 🥷', at('2026-11-30T08:14:10Z'))).toEqual({
      source: 'monobank',
      status: 'transaction',
      tx: { kind: 'expense', amount: 232.14, currency: 'UAH', description: 'LIQPAY*VPI-SERVIS tick', bankCategory: 'Transport', card: null, date: at('2026-11-30T08:14:10Z'), balance: 1606.26 },
    });
  });

  it('income with a plus; confirmations and offers add nothing', () => {
    const r = parse('monobank', '💰 +1 500₴', 'Від: Іван І.\nБаланс 3 106.26₴');
    expect(r.status === 'transaction' && [r.tx.kind, r.tx.amount, r.tx.description]).toEqual(['income', 1500, 'Від: Іван І.']);
    expect(parse('monobank', 'Підтвердження операції', 'Підтвердіть списання з картки 4441********00\nLIQPAY*VPI-SERVIS ticket').status).toBe('ignored');
    expect(parse('monobank', 'Кешбек', 'Доступні нові категорії кешбеку на цей місяць!').status).toBe('ignored');
    expect(parse('monobank', 'Apple до свят', '10% кешбеку чи Покупка Частинами від 15 платежів — до 6 грудня').status).toBe('ignored');
  });
});

describe('Bybit Card', () => {
  it('an authorization: amount, currency, merchant, the time it names (UTC)', () => {
    expect(
      parse('Bybit', 'Bybit Card - Authorization Successful', 'Authorization of 2.84 USD at EPC*EPIC GAMES STORE was made on 2026-11-29 21:06:44.', at('2026-11-29T21:06:46Z')),
    ).toEqual({ source: 'bybit', status: 'transaction', tx: { kind: 'expense', amount: 2.84, currency: 'USD', description: 'EPC*EPIC GAMES STORE', card: null, date: at('2026-11-29T21:06:44Z') } });
  });

  it('price alerts, cashback and confirmations add nothing', () => {
    const noise: [string, string][] = [
      ['BTC rises above $47,000 🚀', 'Check it out now'],
      ['IRENUSDT Up Today🚀', 'IRENUSDT is up 9.7% to $14.94 - Check it out now'],
      ['Bybit Card — Auto Cashback Rewards! 🎉', "You're eligible for ~0.05 USDT cashback. It will be credited once your transaction is completed by the merchant. Check it out now!"],
      ['Purchase Confirmation', 'Please click here to confirm your online purchase.'],
      ['2% cashback unlocked this month!', 'You’ve secured the Base Tier, eligible for up to $5 cashback.'],
    ];
    for (const [title, text] of noise) expect(parse('Bybit', title, text)).toMatchObject({ status: 'ignored', reason: 'not_a_transaction' });
  });
});

describe('sources', () => {
  it('Wallet, Binance and unknown apps are not read', () => {
    expect(parse('Wallet', 'Privatbank', '680,98 UAH')).toEqual({ source: null, status: 'ignored', reason: 'unknown_source' });
    expect(parse('Binance', 'x', 'y').status).toBe('ignored');
  });

  it('money: spaces, no-break spaces, comma decimals', () => {
    expect([parseMoney('1 235.6'), parseMoney('1 235,60'), parseMoney('80 089.34'), parseMoney('2.84')]).toEqual([1235.6, 1235.6, 80089.34, 2.84]);
  });
});
