import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { client, closeDb, makeApp, newUid, stored } from './v1-helpers';

jest.setTimeout(20_000);

/**
 * TNX-131: bank notifications posted by the Shortcut become transactions on the account of their rule, at once and
 * once; without a rule they wait for the person to pick the account. Kyiv is UTC+2 in December.
 */
const NOW = new Date('2026-12-05T15:30:00Z');
const app = makeApp({ now: () => NOW });
afterAll(closeDb);

const privat = (amount: string, merchant: string, time = '17:20', category = 'Супермаркети та продукти', card = '4*12') =>
  ({ source: 'Privat24', title: '', text: `-${amount}₴ ${category}. ${merchant}\n${card} ${time}\nБал. 9 000.00₴`, raw: '', receivedAt: '2026-12-05T15:21:08Z' });

async function person() {
  const uid = newUid('bank');
  const api = client(app, uid);
  const account = async (name: string, currency: string) => (await api('POST', '/v1/accounts', { name, type: 'cash', currency, balance: 1000 })).body.id as string;
  const category = async (name: string, type = 'expense') => (await api('POST', '/v1/categories', { name, type })).body.id as string;
  const privatId = await account('Privat', 'UAH');
  const usd = await account('Bybit Card', 'USD');
  const products = await category('Products');
  const cafes = await category('Cafes');
  const other = await category('Other');
  const balance = async (id: string) => (await api('GET', `/v1/accounts/${id}`)).body.balance as number;
  const txs = async () => (await api('GET', '/v1/transactions')).body.data as { id: string; amount: number; categoryId: string; notificationId?: string; description: string; accountId: string; notes?: string; sourceName?: string; date: string }[];
  return { uid, api, privatId, usd, products, cafes, other, balance, txs };
}

describe('bank notifications', () => {
  it('no rule: waits; picking the account adds it and saves the rule; the next one is added at once, once', async () => {
    const p = await person();
    const first = await p.api('POST', '/v1/bank-notifications', privat('680.98', 'АТБ'));
    expect(first).toMatchObject({ status: 201, body: { status: 'pending', reason: 'no_rule', duplicate: false } });
    const waiting = (await p.api('GET', '/v1/bank-notifications')).body.data;
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ source: 'privat24', sourceName: 'Privat24', status: 'pending', parsed: { type: 'expense', amount: 680.98, currency: 'UAH', description: 'АТБ', card: '4*12', date: '2026-12-05T15:20:00.000Z', balance: 9000 } });
    expect(await p.txs()).toEqual([]);

    const picked = await p.api('POST', `/v1/bank-notifications/${first.body.id}/account`, { accountId: p.privatId });
    expect(picked).toMatchObject({ status: 200, body: { added: 1, notification: { status: 'added' }, rule: { source: 'privat24', card: '4*12', accountId: p.privatId } } });
    expect((await p.api('GET', '/v1/bank-notifications')).body.data).toEqual([]);
    const [tx] = await p.txs();
    expect(tx).toMatchObject({ amount: 680.98, description: 'АТБ', categoryId: p.products, notificationId: first.body.id, sourceName: 'Privat24', accountId: p.privatId, date: '2026-12-05T15:20:00.000Z' });
    expect(await p.balance(p.privatId)).toBeCloseTo(1000 - 680.98, 2);

    const second = await p.api('POST', '/v1/bank-notifications', privat('58', 'Велмарт', '17:25', 'Ресторани, кафе, бари'));
    expect(second).toMatchObject({ status: 201, body: { status: 'added', duplicate: false } });
    const again = await p.api('POST', '/v1/bank-notifications', privat('58', 'Велмарт', '17:25', 'Ресторани, кафе, бари'));
    expect(again).toMatchObject({ status: 200, body: { id: second.body.id, status: 'added', transactionId: second.body.transactionId, duplicate: true } });
    expect(await p.txs()).toHaveLength(2);
    expect(await p.balance(p.privatId)).toBeCloseTo(1000 - 680.98 - 58, 2);
    // No «Restaurants & Cafes» category: Other.
    expect((await p.txs()).find((t) => t.description === 'Велмарт')?.categoryId).toBe(p.other);
    const doc = await stored(C.BANK_NOTIFICATIONS, second.body.id);
    expect(doc).toMatchObject({ userId: p.uid, status: 'added', transactionId: second.body.transactionId, app: 'Privat24' });
  });

  it('two account picks at once add the waiting notification once', async () => {
    const p = await person();
    const n = await p.api('POST', '/v1/bank-notifications', privat('300', 'АТБ'));
    const both = await Promise.all([
      p.api('POST', `/v1/bank-notifications/${n.body.id}/account`, { accountId: p.privatId }),
      p.api('POST', '/v1/bank-notifications/rules', { source: 'privat24', card: '4*12', accountId: p.privatId }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(both.map((r) => r.body.added).sort()).toEqual([0, 1]);
    expect(await p.txs()).toHaveLength(1);
    expect(await p.balance(p.privatId)).toBeCloseTo(700, 2);
  });

  it('a rule without a category of that kind: waits with the reason', async () => {
    const uid = newUid('bank');
    const api = client(app, uid);
    const acc = (await api('POST', '/v1/accounts', { name: 'P', type: 'cash', currency: 'UAH', balance: 0 })).body.id;
    await api('POST', '/v1/bank-notifications/rules', { source: 'privat24', accountId: acc });
    // No categories yet (the app creates the defaults on first sign-in).
    expect((await api('GET', '/v1/categories')).body.data).toEqual([]);
    expect((await api('POST', '/v1/bank-notifications', privat('1', 'АТБ'))).body).toMatchObject({ status: 'pending', reason: 'no_category' });
  });

  it('the category a name had before wins over the bank category', async () => {
    const p = await person();
    await p.api('POST', '/v1/transactions', { accountId: p.privatId, type: 'expense', amount: 10, categoryId: p.cafes, description: 'АТБ', date: '2026-12-01T10:00:00Z' });
    await p.api('POST', '/v1/bank-notifications/rules', { source: 'privat24', card: '4*12', accountId: p.privatId });
    const r = await p.api('POST', '/v1/bank-notifications', privat('100', 'АТБ'));
    expect(r.body.status).toBe('added');
    expect((await p.api('GET', `/v1/transactions/${r.body.transactionId}`)).body.categoryId).toBe(p.cafes);
  });

  it('Bybit Card to a USD account; another currency is converted and noted', async () => {
    const p = await person();
    expect((await p.api('POST', '/v1/bank-notifications/rules', { source: 'Bybit', accountId: p.usd })).status).toBe(201);
    const r = await p.api('POST', '/v1/bank-notifications', {
      source: 'Bybit',
      title: 'Bybit Card - Authorization Successful',
      text: 'Authorization of 2.84 USD at EPC*EPIC GAMES STORE was made on 2026-12-05 15:20:44.',
    });
    expect(r.body.status).toBe('added');
    expect((await p.api('GET', `/v1/transactions/${r.body.transactionId}`)).body).toMatchObject({ amount: 2.84, currency: 'USD', description: 'EPC*EPIC GAMES STORE', sourceName: 'Bybit Card', date: '2026-12-05T15:20:44.000Z' });

    // monobank to the USD account: 400 ₴ at 40 ₴ per $.
    await p.api('POST', '/v1/bank-notifications/rules', { source: 'monobank', accountId: p.usd });
    const mono = await p.api('POST', '/v1/bank-notifications', { source: 'monobank', title: '🛒 400.00₴', text: 'Сільпо\nБаланс 1 000.00₴' });
    expect((await p.api('GET', `/v1/transactions/${mono.body.transactionId}`)).body).toMatchObject({ amount: 10, currency: 'USD', categoryId: p.products, notes: '400 UAH from the notification' });
  });

  it('noise, declined payments and unknown apps are kept as ignored and add nothing', async () => {
    const p = await person();
    await p.api('POST', '/v1/bank-notifications/rules', { source: 'bybit', accountId: p.usd });
    const sent = [
      { source: 'Bybit', title: 'BTC rises above $47,000 🚀', text: 'Check it out now' },
      { source: 'Privat24', title: '', text: 'Відмова.  Перевищено інтернет-ліміт. NovaPay -2 574.75₴ 4*12 14:14' },
      { source: 'Wallet', title: 'Privatbank', text: '680,98 UAH' },
    ];
    const answers = [];
    for (const b of sent) answers.push((await p.api('POST', '/v1/bank-notifications', b)).body);
    expect(answers.map((a) => [a.status, a.reason])).toEqual([
      ['ignored', 'not_a_transaction'],
      ['ignored', 'declined'],
      ['ignored', 'unknown_source'],
    ]);
    expect(await p.txs()).toEqual([]);
    expect((await p.api('GET', '/v1/bank-notifications')).body.data).toEqual([]);
    expect((await p.api('GET', `/v1/bank-notifications/${answers[0].id}`)).body).toMatchObject({ status: 'ignored', title: 'BTC rises above $47,000 🚀' });
  });

  it('rules: list, move to another account, delete → the next one waits; only one\'s own', async () => {
    const p = await person();
    const rule = (await p.api('POST', '/v1/bank-notifications/rules', { source: 'privat24', card: '4*12', accountId: p.privatId })).body;
    expect((await p.api('GET', '/v1/bank-notifications/rules')).body.data).toEqual([expect.objectContaining({ id: rule.id, sourceName: 'Privat24', card: '4*12', accountId: p.privatId })]);
    expect((await p.api('PATCH', `/v1/bank-notifications/rules/${rule.id}`, { accountId: p.usd })).body.accountId).toBe(p.usd);
    const q = await person();
    expect((await q.api('DELETE', `/v1/bank-notifications/rules/${rule.id}`)).status).toBe(404);
    expect((await p.api('DELETE', `/v1/bank-notifications/rules/${rule.id}`)).status).toBe(204);
    const r = await p.api('POST', '/v1/bank-notifications', privat('10', 'АТБ'));
    expect(r.body.status).toBe('pending');
    expect((await q.api('GET', `/v1/bank-notifications/${r.body.id}`)).status).toBe(404);
    expect((await q.api('POST', `/v1/bank-notifications/${r.body.id}/account`, { accountId: q.privatId })).status).toBe(404);
    // Someone else's account is refused.
    expect((await p.api('POST', `/v1/bank-notifications/${r.body.id}/account`, { accountId: q.privatId })).status).toBe(400);
  });

  it('a card rule wins; a source rule covers other cards; the raw text alone is enough', async () => {
    const p = await person();
    await p.api('POST', '/v1/bank-notifications/rules', { source: 'privat24', accountId: p.usd });
    await p.api('POST', '/v1/bank-notifications/rules', { source: 'privat24', card: '4*12', accountId: p.privatId });
    const own = await p.api('POST', '/v1/bank-notifications', privat('20', 'АТБ', '17:10'));
    const other = await p.api('POST', '/v1/bank-notifications', { source: 'Privat24', raw: '-40₴ Супермаркети та продукти. АТБ\n4*99 17:11\nБал. 100₴' });
    expect((await p.api('GET', `/v1/transactions/${own.body.transactionId}`)).body.accountId).toBe(p.privatId);
    expect((await p.api('GET', `/v1/transactions/${other.body.transactionId}`)).body).toMatchObject({ accountId: p.usd, amount: 1 });
    expect((await p.api('POST', '/v1/bank-notifications', { source: 'Privat24' })).status).toBe(400);
  });
});
