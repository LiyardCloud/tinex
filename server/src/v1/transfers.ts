import { Hono } from 'hono';
import { marketRateOf, round2, transferPairCreate, transferPairUpdate, type TransferView } from '@/modules/finance';
import type { AuthEnv } from '../auth';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, iso, notFound, parseBody, parseQuery } from './http';
import type { Ledger } from './ledger';
import { transferCreate, transferList, transferUpdate } from './schemas';

/** A transfer as the API shows it: the pair as one money movement, with both leg ids. */
export const transferJson = (t: TransferView) => ({
  id: t.id,
  date: iso(t.date),
  fromAccountId: t.fromAccountId ?? null,
  toAccountId: t.toAccountId ?? null,
  amountFrom: t.amountFrom,
  currencyFrom: t.out?.currency ?? null,
  amountTo: t.amountTo,
  currencyTo: t.in?.currency ?? null,
  fee: t.fee,
  /** Target currency per 1 unit of the source when the transfer was made; the loss is counted against it. */
  marketRate: t.marketRate ?? null,
  notes: t.out?.notes ?? t.in?.notes ?? null,
  outTransactionId: t.out?.id ?? null,
  inTransactionId: t.in?.id ?? null,
  createdAt: iso(t.createdAt),
});

async function getTransfer(ledger: Ledger, id: string): Promise<TransferView> {
  const [tr] = await ledger.transfersFromLegs(await ledger.transferLegs(id));
  if (!tr) throw notFound('transfer');
  return tr;
}

const account = (ledger: Ledger, id: string, field: string) =>
  ledger.account(id).catch(() => {
    throw badRequest(`${field}: no such account`);
  });

/**
 * /v1/transfers — a transfer is a Transfer Out / Transfer In pair of transactions (`pairId`), written together as
 * in the app: Transfer Out keeps the market rate of the moment (the loss is counted against it), the fee leaves
 * the source account. The id of a transfer is its pair id.
 */
export function transferRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const q = parseQuery(c, transferList);
    const ledger = ledgerOf(deps, c);
    const outCategoryId = await ledger.transferOutCategoryId();
    if (!outCategoryId) return c.json(list([]));
    // Pages of Transfer Out legs (newest first), then their partners.
    const page = await ledger.page(ledger.transactionsQuery({ categoryId: outCategoryId }), q.limit, q.cursor, (t) => t);
    const legs = [...page.items, ...(await ledger.partnerLegs(page.items))];
    const transfers = (await ledger.transfersFromLegs(legs)).sort((a, b) => b.date.getTime() - a.date.getTime());
    return c.json(list(transfers.map(transferJson), page.nextCursor));
  });

  r.get('/:id', async (c) => c.json(transferJson(await getTransfer(ledgerOf(deps, c), c.req.param('id')))));

  r.post('/', async (c) => {
    const body = await parseBody(c, transferCreate);
    const ledger = ledgerOf(deps, c);
    const [from, to] = await Promise.all([account(ledger, body.fromAccountId, 'fromAccountId'), account(ledger, body.toAccountId, 'toAccountId')]);
    const { rates } = await deps.rates();
    const amountTo = body.amountTo ?? (from.currency === to.currency ? body.amountFrom : round2(body.amountFrom * marketRateOf(rates, from.currency, to.currency)));
    const ids = await ledger.transferCategoryIds();
    const pairId = ledger.newId();
    const pair = transferPairCreate(
      { from, to, amountFrom: body.amountFrom, amountTo, fee: body.fee ?? 0, date: body.date ?? deps.now(), notes: body.notes ?? '' },
      { pairId, ...ids },
      rates,
    );
    const { currency: outCurrency, ...out } = pair.out;
    const { currency: inCurrency, ...inLeg } = pair.in;
    await ledger.createTransactions([
      { input: out, currency: outCurrency },
      { input: inLeg, currency: inCurrency },
    ]);
    return c.json(transferJson(await getTransfer(ledger, pairId)), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, transferUpdate);
    const ledger = ledgerOf(deps, c);
    const tr = await getTransfer(ledger, id);
    if (!tr.out || !tr.in) throw badRequest('This transfer has only one side; delete it and add it again');
    const [fromAccount, toAccount, accounts] = await Promise.all([
      body.fromAccountId ? account(ledger, body.fromAccountId, 'fromAccountId') : undefined,
      body.toAccountId ? account(ledger, body.toAccountId, 'toAccountId') : undefined,
      ledger.accounts(),
    ]);
    const { rates } = await deps.rates();
    let legs;
    try {
      legs = transferPairUpdate(tr, { fromAccount, toAccount, amountFrom: body.amountFrom, amountTo: body.amountTo, fee: body.fee, date: body.date }, accounts, rates);
    } catch (err) {
      throw badRequest((err as Error).message.replace(/^transferPairUpdate: /, ''));
    }
    await ledger.updateTransactions([legs.out, legs.in]);
    return c.json(transferJson(await getTransfer(ledger, id)));
  });

  r.delete('/:id', async (c) => {
    const ledger = ledgerOf(deps, c);
    const tr = await getTransfer(ledger, c.req.param('id'));
    const ids = [tr.out?.id, tr.in?.id].filter((x): x is string => !!x);
    await ledger.deleteTransactions(ids);
    deps.txCache.forget(ledger.uid, ids);
    return c.body(null, 204);
  });

  return r;
}
