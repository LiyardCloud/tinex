import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createSeed } from '../../scripts/seed-emulator/mock/seed';
import { RATES_TO_UAH } from '../../scripts/seed-emulator/mock/rates';
import { toProduction } from '../../scripts/seed-emulator/transform';
import { periodOf } from '@/lib/period';
import { buildFinanceData, categoryBreakdown, periodTotals } from '@/modules/finance';
import { fixedRates } from '../src/rates';
import { client, closeDb, makeApp, newUid, seedInput, writeSeed } from './v1-helpers';

/**
 * TNX-116: the MCP server at /mcp, driven by the SDK's own client over Streamable HTTP (the transport Claude
 * uses). The tools are /v1 calls: the numbers are the Analytics screen's, writes follow the API rules, and a
 * deletion needs the confirmation code from its first call.
 */
const now = new Date('2026-12-05T10:00:00Z');
const rates = { USD: 1, UAH: RATES_TO_UAH.USD / RATES_TO_UAH.UAH, EUR: RATES_TO_UAH.USD / RATES_TO_UAH.EUR };
const uid = newUid('mcp');
const docs = toProduction(createSeed(now), uid, now, '1.3.0');
const app = makeApp({ rates: fixedRates(rates), now: () => now });
const api = client(app, uid);

/** An MCP client of `app` with this bearer token. */
async function connect(token: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL('http://api.test/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: async (url, init) => app.request(String(url), init),
  });
  const c = new Client({ name: 'tinex-test', version: '1.0.0' });
  await c.connect(transport);
  return c;
}

const json = (r: unknown) => JSON.parse(((r as CallToolResult).content[0] as { text: string }).text);

let writer: Client;
let reader: Client;

beforeAll(async () => {
  await writeSeed(uid, docs);
  const w = await api('POST', '/v1/tokens', { name: 'Claude Code', scope: 'write', expiresInDays: null });
  const r = await api('POST', '/v1/tokens', { name: 'Read only', scope: 'read', expiresInDays: null });
  writer = await connect(w.body.token);
  reader = await connect(r.body.token);
});
afterAll(async () => {
  await writer?.close();
  await reader?.close();
  await closeDb();
});

describe('MCP server', () => {
  it('needs a token, answers POST only, and lists the tools by access', async () => {
    const anon = await app.request('/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(anon.status).toBe(401);
    expect(anon.headers.get('WWW-Authenticate')).toContain('resource_metadata=');
    const fb = await app.request('/mcp', { method: 'POST', headers: { Authorization: `Bearer uid:${uid}` } });
    expect(fb.status).toBe(401); // Firebase sign-ins are for the app, not for MCP clients

    const w = (await writer.listTools()).tools;
    const names = w.map((t) => t.name);
    for (const n of ['get_analytics', 'get_overview', 'list_accounts', 'list_transactions', 'list_budgets', 'list_scheduled', 'list_wishlists', 'add_transaction', 'update_transfer', 'add_wish', 'delete_transaction']) {
      expect(names).toContain(n);
    }
    expect(w.find((t) => t.name === 'delete_transaction')?.annotations?.destructiveHint).toBe(true);
    expect(w.find((t) => t.name === 'get_analytics')?.annotations?.readOnlyHint).toBe(true);
    expect(w.find((t) => t.name === 'add_transaction')?.inputSchema.required).toEqual(expect.arrayContaining(['accountId', 'type', 'amount', 'categoryId']));

    const r = (await reader.listTools()).tools.map((t) => t.name);
    expect(r).toContain('get_analytics');
    expect(r.some((n) => /^(add|update|delete)_/.test(n))).toBe(false);
    const refused = await reader.callTool({ name: 'add_transaction', arguments: {} });
    expect(refused.isError).toBe(true);
  });

  it('«how much did I spend this month» = Analytics (this month, Europe/Kyiv)', async () => {
    const res = json(await writer.callTool({ name: 'get_analytics', arguments: {} }));
    // The Analytics screen on a phone in Kyiv: PeriodSummaryCard = periodTotals of periodOf('month') in local time.
    // scripts/test-server.mjs runs the tests in Europe/Kyiv: lib/period here works like the app on a phone in Kyiv.
    expect(['Europe/Kyiv', 'Europe/Kiev']).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const data = buildFinanceData(seedInput(uid, docs, rates));
    const p = periodOf('month', now);
    const screen = { totals: periodTotals(data, p, 'UAH', undefined, now), cats: categoryBreakdown(data, p, 'UAH', 'expense', now).filter((c) => c.amount > 0) };
    expect(res.currency).toBe('UAH');
    expect(res.timeZone).toBe('Europe/Kyiv');
    expect(res.period).toMatchObject({ unit: 'month', firstDay: '2026-12-01', lastDay: '2026-12-31', from: '2026-11-30T22:00:00.000Z', current: true });
    expect(res.spent).toBe(screen.totals.expense);
    expect(res.income).toBe(screen.totals.income);
    expect(res.spent).toBeGreaterThan(0);
    expect(res.categories.expense.map((c: { categoryId: string; amount: number }) => [c.categoryId, c.amount])).toEqual(
      screen.cats.map((c) => [c.category.id, c.amount]),
    );
    // Last month, and the same numbers over REST.
    const prev = json(await writer.callTool({ name: 'get_analytics', arguments: { offset: -1 } }));
    expect(prev.period.firstDay).toBe('2026-11-01');
    expect((await api('GET', '/v1/analytics')).body.spent).toBe(res.spent);
  });

  it('counts the month in the person\'s time zone', async () => {
    const other = newUid('mcp-tz');
    const a = client(app, other);
    const acc = (await a('POST', '/v1/accounts', { name: 'Cash', type: 'cash', currency: 'UAH' })).body;
    const cat = (await a('POST', '/v1/categories', { name: 'Food', type: 'expense' })).body;
    // 1 Dec 01:30 in Kyiv is still 30 Nov in UTC.
    await a('POST', '/v1/transactions', { accountId: acc.id, type: 'expense', amount: 100, categoryId: cat.id, date: '2026-11-30T23:30:00Z' });
    const kyiv = (await a('GET', '/v1/analytics?currency=UAH')).body;
    const utc = (await a('GET', '/v1/analytics?timeZone=UTC&currency=UAH')).body;
    expect(kyiv.spent).toBe(100);
    expect(utc.spent).toBe(0);
    // In UTC it is November's: the previous month (the running month's «previous» is cut at today's date).
    expect((await a('GET', '/v1/analytics?timeZone=UTC&currency=UAH&offset=-1')).body.spent).toBe(100);
    expect((await a('GET', '/v1/analytics?timeZone=Mars/Base')).status).toBe(400);
    expect((await a('GET', '/v1/analytics?period=custom&from=2026-11-30&to=2026-11-30&timeZone=UTC&currency=UAH')).body.spent).toBe(100);
  });

  it('writes go through the API rules and errors come back to the model', async () => {
    const accounts = json(await writer.callTool({ name: 'list_accounts', arguments: {} })).data;
    const acc = accounts.find((x: { currency: string; archived: boolean }) => x.currency === 'UAH' && !x.archived);
    const bad = await writer.callTool({ name: 'add_transaction', arguments: { accountId: acc.id, type: 'expense', amount: 10, categoryId: 'nope' } });
    expect(bad.isError).toBe(true);
    expect(json(bad)).toMatchObject({ status: 400, error: 'bad_request' });

    const cats = json(await writer.callTool({ name: 'list_categories', arguments: {} })).data;
    const cat = cats.find((c: { type: string; system: boolean }) => c.type === 'expense' && !c.system);
    const before = (await api('GET', `/v1/accounts/${acc.id}`)).body.balance;
    const tx = json(await writer.callTool({ name: 'add_transaction', arguments: { accountId: acc.id, type: 'expense', amount: 12.345, categoryId: cat.id, description: 'MCP coffee', date: '2026-12-04T09:00:00+02:00' } }));
    expect(tx).toMatchObject({ amount: 12.35, description: 'MCP coffee', date: '2026-12-04T07:00:00.000Z' });
    expect((await api('GET', `/v1/accounts/${acc.id}`)).body.balance).toBeCloseTo(before - 12.35, 2);
    const changed = json(await writer.callTool({ name: 'update_transaction', arguments: { id: tx.id, amount: 15 } }));
    expect(changed.amount).toBe(15);
  });

  it('deletes only with the confirmation code from the first call', async () => {
    const acc = json(await writer.callTool({ name: 'list_accounts', arguments: {} })).data.find((x: { currency: string; archived: boolean }) => x.currency === 'UAH' && !x.archived);
    const cat = json(await writer.callTool({ name: 'list_categories', arguments: {} })).data.find((c: { type: string; system: boolean }) => c.type === 'expense' && !c.system);
    const balance = async () => (await api('GET', `/v1/accounts/${acc.id}`)).body.balance;
    const start = await balance();
    const tx = json(await writer.callTool({ name: 'add_transaction', arguments: { accountId: acc.id, type: 'expense', amount: 40, categoryId: cat.id, description: 'To delete' } }));
    const other = json(await writer.callTool({ name: 'add_transaction', arguments: { accountId: acc.id, type: 'expense', amount: 1, categoryId: cat.id, description: 'Keep' } }));

    // Step 1: a description and a code; nothing is deleted.
    const ask = json(await writer.callTool({ name: 'delete_transaction', arguments: { id: tx.id } }));
    expect(ask).toMatchObject({ confirmationRequired: true, willDelete: { kind: 'transaction', id: tx.id, amount: 40, description: 'To delete' } });
    expect(typeof ask.confirm).toBe('string');
    expect((await api('GET', `/v1/transactions/${tx.id}`)).status).toBe(200);

    // A made-up code, or the code of another transaction: refused, nothing deleted.
    for (const args of [{ id: tx.id, confirm: 'yes' }, { id: tx.id, confirm: `${ask.confirm.split('.')[0]}.AAAAAAAAAAAAAAAAAAAAAA` }, { id: other.id, confirm: ask.confirm }]) {
      const r = await writer.callTool({ name: 'delete_transaction', arguments: args });
      expect(r.isError).toBe(true);
      expect(json(r).error).toBe('confirmation_invalid');
    }
    expect((await api('GET', `/v1/transactions/${tx.id}`)).status).toBe(200);
    expect((await api('GET', `/v1/transactions/${other.id}`)).status).toBe(200);
    // Another person's MCP client can't use the code either (it is bound to the person).
    const stranger = newUid('mcp-other');
    const sTok = (await client(app, stranger)('POST', '/v1/tokens', { name: 'x', scope: 'write', expiresInDays: null })).body.token;
    const s = await connect(sTok);
    expect((await s.callTool({ name: 'delete_transaction', arguments: { id: tx.id, confirm: ask.confirm } })).isError).toBe(true);
    await s.close();
    expect((await api('GET', `/v1/transactions/${tx.id}`)).status).toBe(200);

    // Step 2 with the code: deleted, the balance is back.
    const done = await writer.callTool({ name: 'delete_transaction', arguments: { id: tx.id, confirm: ask.confirm } });
    expect(done.isError).toBeFalsy();
    expect((await api('GET', `/v1/transactions/${tx.id}`)).status).toBe(404);
    expect(await balance()).toBeCloseTo(start - 1, 2);
  });

  it('a transfer, a budget and a wish through the tools', async () => {
    const accounts = json(await writer.callTool({ name: 'list_accounts', arguments: {} })).data.filter((x: { archived: boolean }) => !x.archived);
    const [from, to] = accounts.filter((x: { currency: string }) => x.currency === 'UAH');
    const tr = json(await writer.callTool({ name: 'add_transfer', arguments: { fromAccountId: from.id, toAccountId: to.id, amountFrom: 50 } }));
    expect(tr.amountFrom).toBe(50);
    expect(json(await writer.callTool({ name: 'update_transfer', arguments: { id: tr.id, amountFrom: 60, amountTo: 60 } })).amountTo).toBe(60);
    const ask = json(await writer.callTool({ name: 'delete_transfer', arguments: { id: tr.id } }));
    expect(ask.confirmationRequired).toBe(true);
    expect((await writer.callTool({ name: 'delete_transfer', arguments: { id: tr.id, confirm: ask.confirm } })).isError).toBeFalsy();
    expect((await api('GET', `/v1/transfers/${tr.id}`)).status).toBe(404);

    const lists = json(await writer.callTool({ name: 'list_wishlists', arguments: {} })).data;
    const wish = json(await writer.callTool({ name: 'add_wish', arguments: { wishlistId: lists[0].id, name: 'Headphones', amount: 199, currency: 'USD' } }));
    expect(json(await writer.callTool({ name: 'update_wish', arguments: { wishlistId: lists[0].id, wishId: wish.id, status: 'confirmed' } })).status).toBe('confirmed');
    const wAsk = json(await writer.callTool({ name: 'delete_wish', arguments: { wishlistId: lists[0].id, wishId: wish.id } }));
    expect(wAsk.willDelete.name).toBe('Headphones');
    await writer.callTool({ name: 'delete_wish', arguments: { wishlistId: lists[0].id, wishId: wish.id, confirm: wAsk.confirm } });
    expect((await api('GET', `/v1/wishlists/${lists[0].id}/items/${wish.id}`)).status).toBe(404);

    const budgets = json(await writer.callTool({ name: 'list_budgets', arguments: {} })).data;
    expect(Array.isArray(budgets)).toBe(true);
  });

  it('GET and DELETE are refused (stateless server)', async () => {
    const tok = (await api('POST', '/v1/tokens', { name: 'g', scope: 'read', expiresInDays: null })).body.token;
    for (const method of ['GET', 'DELETE']) {
      const res = await app.request('/mcp', { method, headers: { Authorization: `Bearer ${tok}`, Accept: 'text/event-stream' } });
      expect(res.status).toBe(405);
    }
  });
});
