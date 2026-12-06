import { Hono } from 'hono';
import type { Category, Transaction, UpdateTransactionInput } from '@/core/models';
import { isTransferCategory } from '@/modules/finance';
import type { AuthEnv } from '../auth';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, conflict, notFound, parseBody, parseQuery } from './http';
import type { Ledger } from './ledger';
import { transactionJson } from './map';
import { transactionCreate, transactionList, transactionUpdate } from './schemas';

const isLeg = (t: Transaction, transferCats: Set<string>) => !!t.pairId || transferCats.has(t.categoryId);

const legConflict = (t: Transaction) =>
  conflict('transfer_leg', 'This transaction is one side of a transfer: change or delete it through /v1/transfers', {
    transferId: t.pairId ?? t.id,
  });

/** The category must be the caller's, of the transaction's kind, and not Transfer In / Out. */
async function checkCategory(ledger: Ledger, id: string, type: 'income' | 'expense'): Promise<Category> {
  const cat = await ledger.category(id).catch(() => {
    throw badRequest('categoryId: no such category');
  });
  if (isTransferCategory(cat)) throw badRequest('categoryId: Transfer In / Out are for transfers; use /v1/transfers');
  if (cat.type !== type) throw badRequest(`categoryId: «${cat.name}» is an ${cat.type} category`);
  return cat;
}

/**
 * /v1/transactions — income and expenses. Transfers are pairs of transactions and live under /v1/transfers:
 * the list leaves their legs out, and changing or deleting a leg here is refused (409 transfer_leg).
 */
export function transactionRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const q = parseQuery(c, transactionList);
    const ledger = ledgerOf(deps, c);
    const transferCats = new Set((await ledger.categories()).filter(isTransferCategory).map((x) => x.id));
    const page = await ledger.page(ledger.transactionsQuery(q), q.limit, q.cursor, (t) => (isLeg(t, transferCats) ? null : transactionJson(t)));
    return c.json(list(page.items, page.nextCursor));
  });

  r.get('/:id', async (c) => c.json(transactionJson(await ledgerOf(deps, c).transaction(c.req.param('id')))));

  r.post('/', async (c) => {
    const body = await parseBody(c, transactionCreate);
    const ledger = ledgerOf(deps, c);
    const account = await ledger.account(body.accountId).catch(() => {
      throw badRequest('accountId: no such account');
    });
    await checkCategory(ledger, body.categoryId, body.type);
    const [id] = await ledger.createTransactions([{ input: { ...body, date: body.date ?? deps.now() }, currency: account.currency }]);
    return c.json(transactionJson(await ledger.transaction(id)), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, transactionUpdate);
    const ledger = ledgerOf(deps, c);
    const old = await ledger.transaction(id);
    const transferCats = new Set((await ledger.categories()).filter(isTransferCategory).map((x) => x.id));
    if (isLeg(old, transferCats)) throw legConflict(old);
    if (old.type !== 'income' && old.type !== 'expense') throw conflict('legacy_transaction', 'Old transfer records cannot be changed');
    const input: UpdateTransactionInput = { id, ...body };
    if (body.accountId && body.accountId !== old.accountId) {
      const account = await ledger.account(body.accountId).catch(() => {
        throw badRequest('accountId: no such account');
      });
      input.currency = account.currency;
    }
    const type = body.type ?? old.type;
    if (body.categoryId || body.type) await checkCategory(ledger, body.categoryId ?? old.categoryId, type);
    await ledger.updateTransactions([input]);
    return c.json(transactionJson(await ledger.transaction(id)));
  });

  r.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const ledger = ledgerOf(deps, c);
    const old = await ledger.transaction(id);
    const transferCats = new Set((await ledger.categories()).filter(isTransferCategory).map((x) => x.id));
    if (isLeg(old, transferCats)) throw legConflict(old);
    const n = await ledger.deleteTransactions([id]);
    if (n === 0) throw notFound('transaction');
    deps.txCache.forget(ledger.uid, [id]);
    return c.body(null, 204);
  });

  return r;
}
