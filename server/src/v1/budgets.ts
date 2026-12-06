import { Hono } from 'hono';
import { Timestamp } from 'firebase-admin/firestore';
import { isTransferCategory } from '@/modules/finance';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { AuthEnv } from '../auth';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, conflict, notFound, parseBody } from './http';
import type { Ledger } from './ledger';
import { budgetJson, toBudget } from './map';
import { budgetCreate, budgetUpdate } from './schemas';

/** A budget limits one expense category (not Transfer Out); one active budget per category, as in the app. */
async function checkCategory(ledger: Ledger, categoryId: string, except?: string) {
  const cat = await ledger.category(categoryId).catch(() => {
    throw badRequest('categoryId: no such category');
  });
  if (cat.type !== 'expense' || isTransferCategory(cat)) throw badRequest(`categoryId: «${cat.name}» is not a spending category`);
  if ((await ledger.budgets()).some((b) => b.categoryId === categoryId && b.id !== except)) {
    throw conflict('budget_exists', `«${cat.name}» already has a budget`);
  }
}

async function getBudget(ledger: Ledger, id: string) {
  const d = await ledger.data.get(C.BUDGETS, id);
  if (!d || d.isActive === false) throw notFound('budget');
  return toBudget(d);
}

/** /v1/budgets — active budgets; delete switches a budget off, as the app does. */
export function budgetRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const ledger = ledgerOf(deps, c);
    const [budgets, base] = await Promise.all([ledger.budgets(), ledger.baseCurrency()]);
    return c.json(list(budgets.map((b) => budgetJson(b, base))));
  });

  r.get('/:id', async (c) => {
    const ledger = ledgerOf(deps, c);
    return c.json(budgetJson(await getBudget(ledger, c.req.param('id')), await ledger.baseCurrency()));
  });

  r.post('/', async (c) => {
    const body = await parseBody(c, budgetCreate);
    const ledger = ledgerOf(deps, c);
    await checkCategory(ledger, body.categoryId);
    const base = await ledger.baseCurrency();
    const now = Timestamp.now();
    const ref = deps.db.collection(C.BUDGETS).doc();
    await ref.create({
      userId: ledger.uid,
      categoryId: body.categoryId,
      period: body.period,
      amount: body.amount,
      currency: body.currency ?? base,
      startDate: now,
      alertThreshold: body.alertThreshold ?? 80,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    return c.json(budgetJson(await getBudget(ledger, ref.id), base), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, budgetUpdate);
    const ledger = ledgerOf(deps, c);
    const old = await getBudget(ledger, id);
    if (body.categoryId && body.categoryId !== old.categoryId) await checkCategory(ledger, body.categoryId, id);
    const patch = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    await ledger.data.update(C.BUDGETS, id, { ...patch, updatedAt: Timestamp.now() });
    return c.json(budgetJson(await getBudget(ledger, id), await ledger.baseCurrency()));
  });

  r.delete('/:id', async (c) => {
    const ledger = ledgerOf(deps, c);
    const id = c.req.param('id');
    await getBudget(ledger, id);
    await ledger.data.update(C.BUDGETS, id, { isActive: false, updatedAt: Timestamp.now() });
    return c.body(null, 204);
  });

  return r;
}
