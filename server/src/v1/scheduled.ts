import { Hono } from 'hono';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { isTransferCategory } from '@/modules/finance';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { AuthEnv } from '../auth';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, notFound, parseBody } from './http';
import type { Ledger } from './ledger';
import { scheduledJson, toScheduled } from './map';
import { scheduledCreate, scheduledUpdate } from './schemas';

async function checkCategory(ledger: Ledger, id: string, type: string) {
  const cat = await ledger.category(id).catch(() => {
    throw badRequest('categoryId: no such category');
  });
  if (isTransferCategory(cat)) throw badRequest('categoryId: Transfer In / Out are for transfers');
  if (cat.type !== type) throw badRequest(`categoryId: «${cat.name}» is an ${cat.type} category`);
}

const accountOf = (ledger: Ledger, id: string) =>
  ledger.account(id).catch(() => {
    throw badRequest('accountId: no such account');
  });

async function getScheduled(ledger: Ledger, id: string) {
  const d = await ledger.data.get(C.SCHEDULED_TRANSACTIONS, id);
  if (!d) throw notFound('scheduled payment');
  return toScheduled(d);
}

/**
 * /v1/scheduled — scheduled payments (a forecast: they never change a balance). The amount is in the account's
 * currency; moving a payment to another account takes that account's currency, as the app does.
 */
export function scheduledRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => c.json(list((await ledgerOf(deps, c).scheduled()).map(scheduledJson))));

  r.get('/:id', async (c) => c.json(scheduledJson(await getScheduled(ledgerOf(deps, c), c.req.param('id')))));

  r.post('/', async (c) => {
    const body = await parseBody(c, scheduledCreate);
    const ledger = ledgerOf(deps, c);
    const account = await accountOf(ledger, body.accountId);
    await checkCategory(ledger, body.categoryId, body.type);
    if (body.endDate && body.endDate < body.nextDate) throw badRequest('endDate: before nextDate');
    const now = Timestamp.now();
    const ref = deps.db.collection(C.SCHEDULED_TRANSACTIONS).doc();
    await ref.create({
      userId: ledger.uid,
      accountId: body.accountId,
      type: body.type,
      amount: body.amount,
      currency: account.currency,
      description: body.description,
      categoryId: body.categoryId,
      tags: body.tags ?? [],
      nextDate: Timestamp.fromDate(body.nextDate),
      recurrence: body.recurrence,
      ...(body.endDate ? { endDate: Timestamp.fromDate(body.endDate) } : {}),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    return c.json(scheduledJson(await getScheduled(ledger, ref.id)), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, scheduledUpdate);
    const ledger = ledgerOf(deps, c);
    const old = await getScheduled(ledger, id);
    const patch: Record<string, unknown> = { updatedAt: Timestamp.now() };
    for (const k of ['type', 'amount', 'description', 'categoryId', 'recurrence', 'tags', 'isActive'] as const) {
      if (body[k] !== undefined) patch[k] = body[k];
    }
    if (body.accountId && body.accountId !== old.accountId) {
      patch.accountId = body.accountId;
      patch.currency = (await accountOf(ledger, body.accountId)).currency;
    }
    if (body.nextDate) patch.nextDate = Timestamp.fromDate(body.nextDate);
    if (body.endDate !== undefined) patch.endDate = body.endDate === null ? FieldValue.delete() : Timestamp.fromDate(body.endDate);
    const nextDate = body.nextDate ?? old.nextDate;
    const endDate = body.endDate === undefined ? old.endDate : body.endDate;
    if (endDate && endDate < nextDate) throw badRequest('endDate: before nextDate');
    if (body.categoryId || body.type) await checkCategory(ledger, body.categoryId ?? old.categoryId, body.type ?? old.type);
    await ledger.data.update(C.SCHEDULED_TRANSACTIONS, id, patch);
    return c.json(scheduledJson(await getScheduled(ledger, id)));
  });

  r.delete('/:id', async (c) => {
    const ok = await ledgerOf(deps, c).data.delete(C.SCHEDULED_TRANSACTIONS, c.req.param('id'));
    if (!ok) throw notFound('scheduled payment');
    return c.body(null, 204);
  });

  return r;
}
