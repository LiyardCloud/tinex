import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { client, closeDb, db, makeApp, newUid, RATES, stored } from './v1-helpers';

/**
 * Criterion 1: every /v1 resource has list / get / create / update / delete, with the app's write rules
 * (Firestore emulator). Each describe block uses its own user.
 */
const app = makeApp();
afterAll(closeDb);

/** A user with a UAH and a USD account and an expense + income category. */
async function setup(tag: string) {
  const uid = newUid(tag);
  const api = client(app, uid);
  const uah = (await api('POST', '/v1/accounts', { name: 'Card', type: 'bank', currency: 'UAH', balance: 1000 })).body;
  const usd = (await api('POST', '/v1/accounts', { name: 'Cash', type: 'cash', currency: 'USD', balance: 100 })).body;
  const food = (await api('POST', '/v1/categories', { name: 'Food', type: 'expense', icon: 'ShoppingCart' })).body;
  const salary = (await api('POST', '/v1/categories', { name: 'Salary', type: 'income' })).body;
  return { uid, api, uah, usd, food, salary };
}

const balanceOf = async (id: string) => (await stored(C.ACCOUNTS, id))?.balance;

describe('/v1/accounts', () => {
  it('create, list, get, update, delete', async () => {
    const { api, uah, usd } = await setup('acc');
    expect(uah).toMatchObject({ name: 'Card', currency: 'UAH', balance: 1000, isDefault: false, archived: false });
    const list = await api('GET', '/v1/accounts');
    expect(list.status).toBe(200);
    expect(list.body.data.map((a: { id: string }) => a.id).sort()).toEqual([uah.id, usd.id].sort());
    expect(list.body.nextCursor).toBeNull();
    expect((await api('GET', `/v1/accounts/${uah.id}`)).body.name).toBe('Card');

    const patched = await api('PATCH', `/v1/accounts/${uah.id}`, { name: 'Main card', isDefault: true, isSaving: true });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ name: 'Main card', isDefault: true, isSaving: true });
    // Only one default.
    await api('PATCH', `/v1/accounts/${usd.id}`, { isDefault: true });
    expect((await api('GET', `/v1/accounts/${uah.id}`)).body.isDefault).toBe(false);

    expect((await api('DELETE', `/v1/accounts/${usd.id}`)).status).toBe(204);
    expect((await api('GET', `/v1/accounts/${usd.id}`)).status).toBe(404);
    expect(await stored(C.ACCOUNTS, usd.id)).toBeUndefined();
  });

  it('a balance edit is the balance now, stored as a change (future-dated entries stay counted)', async () => {
    const { api, uah, food } = await setup('accbal');
    // A future expense: stored balance already holds it, the balance now does not.
    await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: 300, categoryId: food.id, date: '2099-01-01' });
    expect(await balanceOf(uah.id)).toBe(700);
    expect((await api('GET', `/v1/accounts/${uah.id}`)).body.balance).toBe(1000);
    const res = await api('PATCH', `/v1/accounts/${uah.id}`, { balance: 1500 });
    expect(res.body.balance).toBe(1500);
    expect(await balanceOf(uah.id)).toBe(1200);
  });

  it('the currency of an account with history is locked; validation and unknown fields → 400', async () => {
    const { api, uah, usd, food } = await setup('acccur');
    expect((await api('PATCH', `/v1/accounts/${usd.id}`, { currency: 'EUR' })).body.currency).toBe('EUR');
    await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: 5, categoryId: food.id });
    const locked = await api('PATCH', `/v1/accounts/${uah.id}`, { currency: 'USD' });
    expect(locked.status).toBe(409);
    expect(locked.body.error).toBe('currency_locked');

    const bad = await api('POST', '/v1/accounts', { name: '', type: 'nope', currency: 'XXX', colour: '#fff' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('bad_request');
    expect(bad.body.details.map((d: { field: string }) => d.field)).toEqual(expect.arrayContaining(['name', 'type', 'currency']));
    expect((await api('PATCH', `/v1/accounts/${uah.id}`, {})).status).toBe(400);
    expect((await api('POST', '/v1/accounts', 'not json')).status).toBe(400);
  });

  it('delete takes the history with it and gives the other side of its transfers back', async () => {
    const { api, uah, usd, food } = await setup('accdel');
    const tx = (await api('POST', '/v1/transactions', { accountId: usd.id, type: 'expense', amount: 10, categoryId: food.id })).body;
    await db.collection(C.IMPORTED_TRANSACTIONS).add({ userId: (await stored(C.ACCOUNTS, usd.id))!.userId, transactionId: tx.id, hash: 'h1' });
    await api('POST', '/v1/transfers', { fromAccountId: uah.id, toAccountId: usd.id, amountFrom: 400, amountTo: 10 });
    expect(await balanceOf(uah.id)).toBe(600);
    const sched = (await api('POST', '/v1/scheduled', { accountId: usd.id, type: 'expense', amount: 3, description: 'Gym', categoryId: food.id, nextDate: '2099-01-01', recurrence: 'monthly' })).body;

    expect((await api('DELETE', `/v1/accounts/${usd.id}`)).status).toBe(204);
    expect(await balanceOf(uah.id)).toBe(1000);
    expect(await stored(C.TRANSACTIONS, tx.id)).toBeUndefined();
    expect(await stored(C.SCHEDULED_TRANSACTIONS, sched.id)).toBeUndefined();
    expect((await db.collection(C.IMPORTED_TRANSACTIONS).where('transactionId', '==', tx.id).get()).empty).toBe(true);
    expect((await api('GET', '/v1/transfers')).body.data).toEqual([]);
  });
});

describe('/v1/transactions', () => {
  it('create, get, update, delete move the account balance', async () => {
    const { api, uah, usd, food } = await setup('tx');
    const created = await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: 99.999, categoryId: food.id, description: 'Lunch', date: '2026-12-01T13:00:00+02:00' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ amount: 100, currency: 'UAH', description: 'Lunch', date: '2026-12-01T11:00:00.000Z' });
    expect(await balanceOf(uah.id)).toBe(900);
    const id = created.body.id;
    expect((await api('GET', `/v1/transactions/${id}`)).body.description).toBe('Lunch');

    // Amount and account change: the old account gets 100 back, the new one pays 20 in its own currency.
    const moved = await api('PATCH', `/v1/transactions/${id}`, { amount: 20, accountId: usd.id });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ amount: 20, accountId: usd.id, currency: 'USD' });
    expect(await balanceOf(uah.id)).toBe(1000);
    expect(await balanceOf(usd.id)).toBe(80);
    expect((await stored(C.TRANSACTIONS, id))!.updatedAt.toMillis()).toBeGreaterThan(Date.now() - 60_000);

    await db.collection(C.IMPORTED_TRANSACTIONS).add({ userId: (await stored(C.TRANSACTIONS, id))!.userId, transactionId: id, hash: 'h2' });
    expect((await api('DELETE', `/v1/transactions/${id}`)).status).toBe(204);
    expect(await balanceOf(usd.id)).toBe(100);
    expect((await db.collection(C.IMPORTED_TRANSACTIONS).where('transactionId', '==', id).get()).empty).toBe(true);
    expect((await api('GET', `/v1/transactions/${id}`)).status).toBe(404);
    expect((await api('DELETE', `/v1/transactions/${id}`)).status).toBe(404);
  });

  it('pages newest first, filters, leaves transfer sides out', async () => {
    const { api, uah, usd, food, salary } = await setup('txlist');
    for (let d = 1; d <= 5; d++) {
      await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: d, categoryId: food.id, date: `2026-11-0${d}` });
    }
    await api('POST', '/v1/transactions', { accountId: usd.id, type: 'income', amount: 50, categoryId: salary.id, date: '2026-11-03' });
    await api('POST', '/v1/transfers', { fromAccountId: uah.id, toAccountId: usd.id, amountFrom: 40, date: '2026-11-04' });

    const all: number[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: { body: { data: { amount: number }[]; nextCursor: string | null } } = await api('GET', `/v1/transactions?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      all.push(...res.body.data.map((t) => t.amount));
      cursor = res.body.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(all.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 50]);

    const first = (await api('GET', '/v1/transactions?limit=3')).body.data;
    expect(first.map((t: { date: string }) => t.date)).toEqual([...first.map((t: { date: string }) => t.date)].sort().reverse());
    const byAcc = (await api('GET', `/v1/transactions?accountId=${usd.id}`)).body.data;
    expect(byAcc.map((t: { amount: number }) => t.amount)).toEqual([50]);
    const range = (await api('GET', '/v1/transactions?from=2026-11-02&to=2026-11-04')).body.data;
    expect(range.map((t: { amount: number }) => t.amount).sort()).toEqual([2, 3, 50]);
    expect((await api('GET', '/v1/transactions?cursor=bm9wZQ')).status).toBe(400);
    expect((await api('GET', `/v1/transactions?accountId=${usd.id}&categoryId=${food.id}`)).status).toBe(400);
    expect((await api('GET', '/v1/transactions?limit=500')).status).toBe(400);
  });

  it('refuses wrong categories, unknown accounts and changes to a transfer side', async () => {
    const { api, uah, usd, food, salary } = await setup('txrules');
    const wrongKind = await api('POST', '/v1/transactions', { accountId: uah.id, type: 'income', amount: 1, categoryId: food.id });
    expect(wrongKind.status).toBe(400);
    expect((await api('POST', '/v1/transactions', { accountId: 'nope', type: 'income', amount: 1, categoryId: salary.id })).status).toBe(400);
    expect((await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: -5, categoryId: food.id })).status).toBe(400);
    const tr = (await api('POST', '/v1/transfers', { fromAccountId: uah.id, toAccountId: usd.id, amountFrom: 40 })).body;
    const cats = (await api('GET', '/v1/categories')).body.data;
    const out = cats.find((c: { name: string }) => c.name === 'Transfer Out');
    expect(out.system).toBe(true);
    expect((await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: 1, categoryId: out.id })).status).toBe(400);
    const leg = await api('PATCH', `/v1/transactions/${tr.outTransactionId}`, { amount: 1 });
    expect(leg.status).toBe(409);
    expect(leg.body).toMatchObject({ error: 'transfer_leg', details: { transferId: tr.id } });
    expect((await api('DELETE', `/v1/transactions/${tr.inTransactionId}`)).status).toBe(409);
  });
});

describe('/v1/transfers', () => {
  it('create a pair, list, get, update both sides, delete both', async () => {
    const { api, uah, usd } = await setup('tr');
    const created = await api('POST', '/v1/transfers', { fromAccountId: uah.id, toAccountId: usd.id, amountFrom: 400, fee: 5, notes: 'Exchange' });
    expect(created.status).toBe(201);
    const tr = created.body;
    // amountTo left out: the market conversion (400 UAH at 40 per USD).
    expect(tr).toMatchObject({ amountFrom: 400, currencyFrom: 'UAH', amountTo: 10, currencyTo: 'USD', fee: 5, marketRate: RATES.USD / RATES.UAH, notes: 'Exchange' });
    expect(await balanceOf(uah.id)).toBe(600);
    expect(await balanceOf(usd.id)).toBe(110);
    const out = await stored(C.TRANSACTIONS, tr.outTransactionId);
    const inLeg = await stored(C.TRANSACTIONS, tr.inTransactionId);
    expect(out).toMatchObject({ pairId: tr.id, type: 'expense', description: 'To Cash', fee: 5 });
    expect(inLeg).toMatchObject({ pairId: tr.id, type: 'income', description: 'From Card' });

    expect((await api('GET', '/v1/transfers')).body.data.map((t: { id: string }) => t.id)).toEqual([tr.id]);
    expect((await api('GET', `/v1/transfers/${tr.id}`)).body.amountTo).toBe(10);

    const patched = await api('PATCH', `/v1/transfers/${tr.id}`, { amountFrom: 800, amountTo: 20, fee: null });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ amountFrom: 800, amountTo: 20, fee: 0 });
    expect(await balanceOf(uah.id)).toBe(200);
    expect(await balanceOf(usd.id)).toBe(120);
    expect((await api('PATCH', `/v1/transfers/${tr.id}`, { toAccountId: uah.id })).status).toBe(400);

    expect((await api('DELETE', `/v1/transfers/${tr.id}`)).status).toBe(204);
    expect(await balanceOf(uah.id)).toBe(1000);
    expect(await balanceOf(usd.id)).toBe(100);
    expect((await api('GET', `/v1/transfers/${tr.id}`)).status).toBe(404);
    expect((await api('POST', '/v1/transfers', { fromAccountId: uah.id, toAccountId: uah.id, amountFrom: 1 })).status).toBe(400);
  });
});

describe('/v1/categories', () => {
  it('create, list, get, update, delete with the dialog rules', async () => {
    const { api, uah, food, salary } = await setup('cat');
    expect(food).toMatchObject({ name: 'Food', type: 'expense', icon: 'ShoppingCart', system: false });
    expect((await stored(C.CATEGORIES, food.id))!.iconName).toBe('ShoppingCart');
    const dup = await api('POST', '/v1/categories', { name: ' food ', type: 'expense' });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe('duplicate_name');
    // Transfers are found by name: a user category can't take it.
    expect((await api('POST', '/v1/categories', { name: 'Transfer Out', type: 'expense' })).body.error).toBe('reserved_name');
    expect((await api('PATCH', `/v1/categories/${food.id}`, { name: 'Transfer In ' })).body.error).toBe('reserved_name');
    expect((await api('POST', '/v1/categories', { name: 'Food', type: 'income' })).status).toBe(201);
    expect((await api('GET', `/v1/categories/${salary.id}`)).body.name).toBe('Salary');
    expect((await api('GET', '/v1/categories')).body.data.length).toBe(3);

    const renamed = await api('PATCH', `/v1/categories/${food.id}`, { name: 'Groceries', color: '#22c55e', icon: 'Coffee' });
    expect(renamed.body).toMatchObject({ name: 'Groceries', color: '#22c55e', icon: 'Coffee' });
    expect((await api('POST', '/v1/categories', { name: 'X', type: 'expense', icon: 'NotAnIcon' })).status).toBe(400);

    // Used: kind locked, delete only by merging.
    await api('POST', '/v1/transactions', { accountId: uah.id, type: 'expense', amount: 7, categoryId: food.id });
    expect((await api('PATCH', `/v1/categories/${food.id}`, { type: 'income' })).body.error).toBe('type_locked');
    const inUse = await api('DELETE', `/v1/categories/${food.id}`);
    expect(inUse.status).toBe(409);
    expect(inUse.body).toMatchObject({ error: 'category_in_use', details: { transactions: 1 } });
    const other = (await api('POST', '/v1/categories', { name: 'Other', type: 'expense' })).body;
    expect((await api('DELETE', `/v1/categories/${food.id}?mergeInto=${salary.id}`)).status).toBe(400);
    expect((await api('DELETE', `/v1/categories/${food.id}?mergeInto=${other.id}`)).status).toBe(204);
    expect((await api('GET', `/v1/categories/${food.id}`)).status).toBe(404);
    expect((await api('GET', '/v1/transactions')).body.data[0].categoryId).toBe(other.id);

    // Unused: plain delete. System: untouchable.
    expect((await api('DELETE', `/v1/categories/${salary.id}`)).status).toBe(204);
    await api('POST', '/v1/transfers', { fromAccountId: uah.id, toAccountId: (await api('GET', '/v1/accounts')).body.data.find((a: { id: string }) => a.id !== uah.id).id, amountFrom: 1 });
    const system = (await api('GET', '/v1/categories')).body.data.find((c: { system: boolean }) => c.system);
    expect((await api('PATCH', `/v1/categories/${system.id}`, { name: 'Mine' })).body.error).toBe('system_category');
    expect((await api('DELETE', `/v1/categories/${system.id}`)).body.error).toBe('system_category');
  });
});

describe('/v1/budgets', () => {
  it('create, list, get, update, delete (switched off)', async () => {
    const { api, food, salary } = await setup('bud');
    const created = await api('POST', '/v1/budgets', { categoryId: food.id, amount: 5000 });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ categoryId: food.id, amount: 5000, currency: 'USD', period: 'month', alertThreshold: 80 });
    const id = created.body.id;
    expect((await api('POST', '/v1/budgets', { categoryId: food.id, amount: 1 })).body.error).toBe('budget_exists');
    expect((await api('POST', '/v1/budgets', { categoryId: salary.id, amount: 1 })).status).toBe(400);
    expect((await api('GET', '/v1/budgets')).body.data.map((b: { id: string }) => b.id)).toEqual([id]);
    expect((await api('GET', `/v1/budgets/${id}`)).body.amount).toBe(5000);
    expect((await api('PATCH', `/v1/budgets/${id}`, { amount: 1200, period: 'week', currency: 'UAH' })).body).toMatchObject({ amount: 1200, period: 'week', currency: 'UAH' });
    expect((await api('DELETE', `/v1/budgets/${id}`)).status).toBe(204);
    expect((await stored(C.BUDGETS, id))!.isActive).toBe(false);
    expect((await api('GET', '/v1/budgets')).body.data).toEqual([]);
    expect((await api('GET', `/v1/budgets/${id}`)).status).toBe(404);
    // Switched off: the category takes a new budget.
    expect((await api('POST', '/v1/budgets', { categoryId: food.id, amount: 1 })).status).toBe(201);
  });
});

describe('/v1/scheduled', () => {
  it('create, list, get, update, delete; never moves a balance', async () => {
    const { api, uah, usd, food, salary } = await setup('sch');
    const created = await api('POST', '/v1/scheduled', {
      accountId: uah.id,
      type: 'expense',
      amount: 250,
      description: 'Internet',
      categoryId: food.id,
      nextDate: '2026-12-20',
      recurrence: 'monthly',
      endDate: '2027-12-20',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ amount: 250, currency: 'UAH', recurrence: 'monthly', isActive: true, endDate: '2027-12-20T00:00:00.000Z' });
    expect(await balanceOf(uah.id)).toBe(1000);
    const id = created.body.id;
    expect((await api('GET', '/v1/scheduled')).body.data.map((s: { id: string }) => s.id)).toEqual([id]);
    expect((await api('GET', `/v1/scheduled/${id}`)).body.description).toBe('Internet');

    expect((await api('PATCH', `/v1/scheduled/${id}`, { endDate: '2000-01-01' })).status).toBe(400);
    const moved = await api('PATCH', `/v1/scheduled/${id}`, { accountId: usd.id, endDate: null, isActive: false });
    expect(moved.body).toMatchObject({ accountId: usd.id, currency: 'USD', isActive: false });
    expect(moved.body.endDate).toBeUndefined();
    expect((await api('PATCH', `/v1/scheduled/${id}`, { categoryId: salary.id })).status).toBe(400);
    expect((await api('POST', '/v1/scheduled', { accountId: uah.id, type: 'expense', amount: 1, description: 'x', categoryId: food.id, nextDate: '2026-12-20', recurrence: 'daily' })).status).toBe(400);
    expect((await api('DELETE', `/v1/scheduled/${id}`)).status).toBe(204);
    expect((await api('GET', `/v1/scheduled/${id}`)).status).toBe(404);
  });
});

describe('/v1/wishlists', () => {
  it('lists and wishes: create, list, get, update, move, delete', async () => {
    const { api } = await setup('wish');
    const shopping = (await api('POST', '/v1/categories', { name: 'Shopping', type: 'expense' })).body;
    const list = (await api('POST', '/v1/wishlists', { name: 'Home', color: '#ec4899' })).body;
    expect(list).toMatchObject({ name: 'Home', description: '', icon: 'Gift' });
    const other = (await api('POST', '/v1/wishlists', { name: 'Tech' })).body;
    expect((await api('GET', '/v1/wishlists')).body.data.length).toBe(2);
    expect((await api('PATCH', `/v1/wishlists/${list.id}`, { description: 'For the flat' })).body.description).toBe('For the flat');
    expect((await api('GET', `/v1/wishlists/${list.id}`)).body.name).toBe('Home');

    const wish = await api('POST', `/v1/wishlists/${list.id}/items`, { name: 'Lamp', amount: 40, currency: 'EUR', url: 'https://shop.example/lamp' });
    expect(wish.status).toBe(201);
    expect(wish.body).toMatchObject({ wishlistId: list.id, status: 'wish', url: 'https://shop.example/lamp' });
    const doc = await stored(C.WISHLIST_ITEMS, wish.body.id);
    expect(doc).toMatchObject({ categoryId: shopping.id, isConfirmed: false, status: 'wish', boughtAt: null });
    expect((await api('GET', `/v1/wishlists/${list.id}/items`)).body.data.length).toBe(1);

    const bought = await api('PATCH', `/v1/wishlists/${list.id}/items/${wish.body.id}`, { status: 'bought', boughtAt: '2026-12-01', url: '' });
    expect(bought.body).toMatchObject({ status: 'bought', boughtAt: '2026-12-01T00:00:00.000Z' });
    expect(bought.body.url).toBeUndefined();
    expect((await stored(C.WISHLIST_ITEMS, wish.body.id))!.isConfirmed).toBe(true);
    const again = await api('PATCH', `/v1/wishlists/${list.id}/items/${wish.body.id}`, { status: 'bought', name: 'Desk lamp' });
    expect(again.body).toMatchObject({ status: 'bought', name: 'Desk lamp', boughtAt: '2026-12-01T00:00:00.000Z' });
    // The wish's category («Shopping») is in use: plain delete refused.
    expect((await api('DELETE', `/v1/categories/${shopping.id}`)).body).toMatchObject({ error: 'category_in_use', details: { wishes: 1 } });
    const moved = await api('PATCH', `/v1/wishlists/${list.id}/items/${wish.body.id}`, { wishlistId: other.id });
    expect(moved.body.wishlistId).toBe(other.id);
    expect((await api('GET', `/v1/wishlists/${list.id}/items/${wish.body.id}`)).status).toBe(404);
    expect((await api('GET', `/v1/wishlists/${other.id}/items/${wish.body.id}`)).body.name).toBe('Desk lamp');
    expect((await api('POST', `/v1/wishlists/${list.id}/items`, { name: 'Bad', amount: 1, currency: 'EUR', url: 'ftp://x' })).status).toBe(400);

    const second = (await api('POST', `/v1/wishlists/${other.id}/items`, { name: 'Phone', amount: 500, currency: 'USD' })).body;
    expect((await api('DELETE', `/v1/wishlists/${other.id}/items/${second.id}`)).status).toBe(204);
    expect((await api('DELETE', `/v1/wishlists/${other.id}`)).status).toBe(204);
    expect(await stored(C.WISHLIST_ITEMS, wish.body.id)).toBeUndefined();
    expect((await api('GET', `/v1/wishlists/${other.id}`)).status).toBe(404);
  });
});

describe('isolation and access', () => {
  it("another user's ids answer 404 on every resource", async () => {
    const a = await setup('isoa');
    const b = client(app, newUid('isob'));
    const tx = (await a.api('POST', '/v1/transactions', { accountId: a.uah.id, type: 'expense', amount: 1, categoryId: a.food.id })).body;
    const tr = (await a.api('POST', '/v1/transfers', { fromAccountId: a.uah.id, toAccountId: a.usd.id, amountFrom: 40 })).body;
    const bud = (await a.api('POST', '/v1/budgets', { categoryId: a.food.id, amount: 1 })).body;
    const wl = (await a.api('POST', '/v1/wishlists', { name: 'A' })).body;
    const item = (await a.api('POST', `/v1/wishlists/${wl.id}/items`, { name: 'A wish', amount: 1, currency: 'USD' })).body;
    const sch = (await a.api('POST', '/v1/scheduled', { accountId: a.uah.id, type: 'expense', amount: 1, description: 'A', categoryId: a.food.id, nextDate: '2099-01-01', recurrence: 'once' })).body;
    for (const path of [
      `/v1/accounts/${a.uah.id}`,
      `/v1/transactions/${tx.id}`,
      `/v1/transfers/${tr.id}`,
      `/v1/categories/${a.food.id}`,
      `/v1/budgets/${bud.id}`,
      `/v1/scheduled/${sch.id}`,
      `/v1/wishlists/${wl.id}/items/${item.id}`,
      `/v1/wishlists/${wl.id}`,
    ]) {
      expect((await b('GET', path)).status).toBe(404);
      expect((await b('DELETE', path)).status).toBe(404);
    }
    expect((await b('PATCH', `/v1/transactions/${tx.id}`, { amount: 5 })).status).toBe(404);
    expect((await b('POST', '/v1/transactions', { accountId: a.uah.id, type: 'expense', amount: 1, categoryId: a.food.id })).status).toBe(400);
    expect((await b('GET', '/v1/transactions')).body.data).toEqual([]);
    // A read creates nothing: B has no Transfer categories and gets an empty list.
    expect((await b('GET', '/v1/transfers')).body.data).toEqual([]);
    expect((await b('GET', '/v1/categories')).body.data).toEqual([]);
    expect((await b('GET', `/v1/transactions?cursor=${Buffer.from(tx.id).toString('base64url')}`)).status).toBe(400);
    expect(await balanceOf(a.uah.id)).toBe(959);
  });
});
