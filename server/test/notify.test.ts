import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { money } from '../src/notify/events';
import { CATCH_UP_MS, lastCheck, Notifier, startNotifySchedule } from '../src/notify/run';
import type { PushMessage, PushSender } from '../src/push/send';
import { PushStore } from '../src/push/store';
import { fixedRates } from '../src/rates';
import { TransactionsCache } from '../src/v1/tx-cache';
import { client, closeDb, db, makeApp, newUid, RATES } from './v1-helpers';

jest.setTimeout(20_000);

/**
 * TNX-129: notification checks — budgets at 80 % / 100 %, tomorrow's scheduled payments, the Sunday summary; each
 * goes out once (notificationLog), switches turn kinds off, an undelivered one is tried again. Kyiv is UTC+2 in
 * December: 2026-12-13 is a Sunday.
 */
const at = (iso: string) => new Date(iso);
const MORNING = at('2026-12-13T07:10:00Z'); // 09:10 Kyiv
const AFTERNOON = at('2026-12-13T12:10:00Z'); // 14:10
const EVENING = at('2026-12-13T18:10:00Z'); // 20:10

let delivered: { endpoint: string; msg: PushMessage }[] = [];
const failing = new Set<string>();
const sender: PushSender = async (sub, payload) => {
  if (failing.has(sub.endpoint)) throw Object.assign(new Error('push service 503'), { statusCode: 503 });
  delivered.push({ endpoint: sub.endpoint, msg: JSON.parse(payload) });
  return { statusCode: 201 };
};

const app = makeApp();
const store = new PushStore(db);
const notifier = new Notifier({ db, store, send: sender, rates: fixedRates(RATES), txCache: new TransactionsCache() });
afterAll(closeDb);
beforeEach(() => {
  delivered = [];
  failing.clear();
});

const KEYS = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };

/** A person with a device, a UAH account, Groceries (budget 1 000 ₴ a month), Cafes and a monthly Netflix tomorrow. */
async function person(settings: Record<string, unknown> = {}) {
  const uid = newUid('notify');
  const api = client(app, uid);
  const endpoint = `https://fcm.googleapis.com/fcm/send/${uid}`;
  await store.save(uid, { endpoint, keys: KEYS, device: 'iPhone' });
  await db.collection(C.USER_SETTINGS).doc(uid).set({ userId: uid, baseCurrency: 'UAH', numberFormat: 'uk-UA', ...settings });
  const account = (await api('POST', '/v1/accounts', { name: 'Mono', type: 'cash', currency: 'UAH', balance: 10000 })).body.id;
  const groceries = (await api('POST', '/v1/categories', { name: 'Groceries', type: 'expense' })).body.id;
  const cafes = (await api('POST', '/v1/categories', { name: 'Cafes', type: 'expense' })).body.id;
  expect((await api('POST', '/v1/budgets', { categoryId: groceries, amount: 1000, currency: 'UAH', period: 'month' })).status).toBe(201);
  const spend = async (categoryId: string, amount: number, date: string) =>
    expect(await api('POST', '/v1/transactions', { accountId: account, type: 'expense', amount, categoryId, description: 'x', date })).toMatchObject({ status: 201 });
  // Last week (Mon 30 Nov – Sun 6 Dec Kyiv is the week before last; 7–13 Dec is this week).
  await spend(cafes, 400, '2026-12-08T10:00:00Z');
  await spend(groceries, 850, '2026-12-09T10:00:00Z');
  await spend(cafes, 500, '2026-12-01T10:00:00Z');
  expect((await api('POST', '/v1/scheduled', { accountId: account, type: 'expense', amount: 300, description: 'Netflix', categoryId: cafes, nextDate: '2026-12-14T07:00:00Z', recurrence: 'monthly' })).status).toBe(201);
  const mine = () => delivered.filter((d) => d.endpoint === endpoint).map((d) => d.msg);
  return { uid, api, endpoint, account, groceries, cafes, spend, mine };
}

describe('notification checks', () => {
  it('morning: budget at 85 % and tomorrow\'s payment, once; afternoon: the budget over; evening: the week', async () => {
    const p = await person();
    await notifier.run(MORNING, [p.uid]);
    expect(p.mine()).toEqual([
      { title: 'Groceries: 85% of the budget', body: `Spent ${money(850, 'UAH')} of ${money(1000, 'UAH')} this month. ${money(150, 'UAH')} left for 19 days.`, url: '/budgets', tag: expect.stringMatching(/^budget-/) },
      { title: 'Tomorrow: Netflix', body: `${money(-300, 'UAH', 'uk-UA', true)} · Mono`, url: '/scheduled', tag: 'scheduled' },
    ]);
    // The same check again (a restart): nothing new. Reads: settings 1 + account 1, categories 2, budget 1,
    // scheduled 1 + base currency 1 + transactions (count + change check, nothing changed) 2 + log 2 = 11.
    delivered = [];
    expect(await notifier.run(MORNING, [p.uid])).toEqual({ users: 1, sent: 0, skipped: 2, errors: 0, reads: 11 });
    expect(p.mine()).toEqual([]);

    await p.spend(p.groceries, 200, '2026-12-13T10:00:00Z');
    await notifier.run(AFTERNOON, [p.uid]);
    expect(p.mine()).toEqual([
      { title: 'Groceries: budget is used up', body: `Spent ${money(1050, 'UAH')} of ${money(1000, 'UAH')} this month, ${money(50, 'UAH')} over.`, url: '/budgets', tag: expect.stringMatching(/^budget-/) },
    ]);

    delivered = [];
    await notifier.run(EVENING, [p.uid]);
    // This week 400 + 850 + 200 = 1 450; last week to the same moment 500: 190 % more.
    expect(p.mine()).toEqual([{ title: `This week you spent ${money(1450, 'UAH')}`, body: `190% more than last week. Most on Groceries: ${money(1050, 'UAH')}.`, url: '/analytics?unit=week', tag: 'weekly' }]);
    const log = await db.collection(C.NOTIFICATION_LOG).where('userId', '==', p.uid).get();
    expect(log.docs.map((d) => d.get('key').replace(/:[^:]+:/, ':<id>:')).sort()).toEqual(
      ['budget:<id>:2026-12-01:100', 'budget:<id>:2026-12-01:80', 'scheduled:2026-12-14', 'weekly:2026-12-07'].map((k) => k.replace(/:[^:]+:/, ':<id>:')).sort(),
    );
  });

  it('switches: a kind that is off is not sent; all off reads nothing else', async () => {
    const p = await person({ notifications: { budgets: false, scheduled: true, weekly: false } });
    await notifier.run(EVENING, [p.uid]);
    expect(p.mine().map((m) => m.tag)).toEqual(['scheduled']);
    const q = await person({ notifications: { budgets: false, scheduled: false, weekly: false } });
    await notifier.run(EVENING, [q.uid]);
    expect(q.mine()).toEqual([]);
  });

  it('an undelivered notification is not logged: the next check sends it', async () => {
    const p = await person({ notifications: { budgets: true, scheduled: false, weekly: false } });
    failing.add(p.endpoint);
    await notifier.run(MORNING, [p.uid]);
    expect(p.mine()).toEqual([]);
    failing.clear();
    await notifier.run(AFTERNOON, [p.uid]);
    expect(p.mine().map((m) => m.title)).toEqual(['Groceries: 85% of the budget']);
  });

  it('nothing before 09:00, no summary on other days or a week without records', async () => {
    const p = await person({ notifications: { budgets: false, scheduled: true, weekly: true } });
    await notifier.run(at('2026-12-13T06:30:00Z'), [p.uid]); // 08:30 Sunday
    await notifier.run(at('2026-12-12T18:30:00Z'), [p.uid]); // 20:30 Saturday: tomorrow is Sunday, no payment
    expect(p.mine()).toEqual([]);
    const empty = await person({ notifications: { budgets: false, scheduled: false, weekly: true } });
    await notifier.run(at('2026-12-20T18:30:00Z'), [empty.uid]); // the next Sunday, nothing recorded that week
    expect(empty.mine()).toEqual([]);
  });

  it('number format and base currency of the person', async () => {
    const p = await person({ numberFormat: 'en-US', baseCurrency: 'USD', notifications: { budgets: false, scheduled: false, weekly: true } });
    await notifier.run(EVENING, [p.uid]);
    // 400 + 850 = 1 250 ₴ this week at 40 ₴ per $ = $31.25 → «$31».
    expect(p.mine().map((m) => m.title)).toEqual(['This week you spent $31']);
  });
});

describe('scheduled payments in the person\'s zone', () => {
  it('«the 1st of every month» is tomorrow on the last day of a 31-day month, wherever the server runs', async () => {
    // Tokyo midnight is the previous afternoon in the process zone (Kyiv): stepping months there would give the 31st.
    const tokyo = new Notifier({ db, store, send: sender, rates: fixedRates(RATES), txCache: new TransactionsCache(), tz: 'Asia/Tokyo' });
    const p = await person({ notifications: { budgets: false, scheduled: true, weekly: false } });
    expect((await p.api('POST', '/v1/scheduled', { accountId: p.account, type: 'expense', amount: 9000, description: 'Rent', categoryId: p.cafes, nextDate: '2026-11-30T15:00:00Z', recurrence: 'monthly' })).status).toBe(201);
    await tokyo.run(at('2026-12-30T00:10:00Z'), [p.uid]); // 30 Dec 09:10 Tokyo: tomorrow is the 31st, no rent
    expect(p.mine()).toEqual([]);
    await tokyo.run(at('2026-12-31T00:10:00Z'), [p.uid]); // 31 Dec 09:10 Tokyo
    expect(p.mine().map((m) => m.title)).toEqual(['Tomorrow: Rent']);
  });
});

describe('who is checked', () => {
  it('everyone with a push device', async () => {
    const p = await person();
    expect((await store.users()).uids).toContain(p.uid);
  });
});

describe('check times', () => {
  const TZ = 'Europe/Kyiv';
  it('09:00, 14:00, 20:00 in Kyiv, summer and winter', () => {
    expect(lastCheck(TZ, at('2026-12-13T06:59:00Z'))).toBeNull();
    expect(lastCheck(TZ, at('2026-12-13T07:00:00Z'))?.toISOString()).toBe('2026-12-13T07:00:00.000Z');
    expect(lastCheck(TZ, at('2026-12-13T13:00:00Z'))?.toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(lastCheck(TZ, at('2026-12-13T21:59:00Z'))?.toISOString()).toBe('2026-12-13T18:00:00.000Z');
    expect(lastCheck(TZ, at('2026-07-01T06:30:00Z'))?.toISOString()).toBe('2026-07-01T06:00:00.000Z');
  });

  it('the schedule runs a check once per check time, and skips one missed by more than the catch-up window', async () => {
    const runs: Date[] = [];
    const fake = { tz: TZ, run: async (now: Date) => (runs.push(now), { users: 0, sent: 0, skipped: 0, errors: 0, reads: 0 }) } as unknown as Notifier;
    let now = at('2026-12-13T07:00:30Z');
    const stop = startNotifySchedule(fake, { tickMs: 5, now: () => now });
    await new Promise((r) => setTimeout(r, 30));
    expect(runs).toHaveLength(1);
    now = at('2026-12-13T07:30:00Z');
    await new Promise((r) => setTimeout(r, 30));
    expect(runs).toHaveLength(1);
    now = new Date(at('2026-12-13T12:00:00Z').getTime() + CATCH_UP_MS + 60_000);
    await new Promise((r) => setTimeout(r, 30));
    expect(runs).toHaveLength(1);
    now = at('2026-12-13T18:00:10Z');
    await new Promise((r) => setTimeout(r, 30));
    stop();
    expect(runs.map((r) => r.toISOString())).toEqual(['2026-12-13T07:00:30.000Z', '2026-12-13T18:00:10.000Z']);
  });
});
