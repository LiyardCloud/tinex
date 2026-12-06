import { Hono } from 'hono';
import { Timestamp } from 'firebase-admin/firestore';
import type { Category } from '@/core/models';
import { isTransferCategory } from '@/modules/finance';
import { prodIconName } from '@/lib/category-icons';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { AuthEnv } from '../auth';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, conflict, parseBody, parseQuery } from './http';
import type { Ledger } from './ledger';
import { categoryJson } from './map';
import { categoryCreate, categoryDelete, categoryUpdate } from './schemas';

/** v2 shows `iconName`; the old app reads `icon` (the category dialog writes both the same way). */
const view = (c: Category) => categoryJson({ ...c, icon: c.iconName ?? c.icon }, isTransferCategory(c));

const systemConflict = () => conflict('system_category', 'Transfer In / Out belong to transfers and cannot be changed or deleted');

/** Names are unique per kind, ignoring case (the category dialog's check). */
async function assertFreeName(ledger: Ledger, name: string, type: string, except?: string) {
  // Transfers are found by these names: a user category with one would turn its transactions into transfers.
  if (isTransferCategory({ name: name.trim() })) throw conflict('reserved_name', `«${name.trim()}» is reserved for transfers`);
  const taken = (await ledger.categories()).some((c) => c.id !== except && c.type === type && c.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (taken) throw conflict('duplicate_name', `There is already an ${type} category «${name}»`);
}

/**
 * /v1/categories — the category dialog's rules: unique names per kind, Transfer In / Out untouchable, the kind
 * locked once transactions or scheduled payments use it; a used category is deleted only by merging it into
 * another (`?mergeInto=<id>`: its transactions, scheduled payments, wishes and budget move there).
 */
export function categoryRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => c.json(list((await ledgerOf(deps, c).categories()).map(view))));

  r.get('/:id', async (c) => c.json(view(await ledgerOf(deps, c).category(c.req.param('id')))));

  r.post('/', async (c) => {
    const body = await parseBody(c, categoryCreate);
    const ledger = ledgerOf(deps, c);
    await assertFreeName(ledger, body.name, body.type);
    const now = Timestamp.now();
    const ref = deps.db.collection(C.CATEGORIES).doc();
    await ref.create({
      userId: ledger.uid,
      name: body.name,
      type: body.type,
      icon: prodIconName(body.icon),
      iconName: body.icon,
      color: body.color,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    });
    return c.json(view(await ledger.category(ref.id)), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, categoryUpdate);
    const ledger = ledgerOf(deps, c);
    const cat = await ledger.category(id);
    if (isTransferCategory(cat)) throw systemConflict();
    const type = body.type ?? cat.type;
    if (body.name || body.type) await assertFreeName(ledger, body.name ?? cat.name, type, id);
    if (body.type && body.type !== cat.type) {
      const used = await ledger.categoryUsage(id);
      if (used.transactions + used.scheduled > 0) {
        throw conflict('type_locked', 'Transactions or scheduled payments use this category: its kind cannot change', used);
      }
    }
    const patch: Record<string, unknown> = { updatedAt: Timestamp.now() };
    if (body.name) patch.name = body.name;
    if (body.type) patch.type = body.type;
    if (body.color) patch.color = body.color;
    if (body.icon) Object.assign(patch, { iconName: body.icon, icon: prodIconName(body.icon) });
    await ledger.data.update(C.CATEGORIES, id, patch);
    return c.json(view(await ledger.category(id)));
  });

  r.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const { mergeInto } = parseQuery(c, categoryDelete);
    const ledger = ledgerOf(deps, c);
    const cat = await ledger.category(id);
    if (isTransferCategory(cat)) throw systemConflict();
    if (mergeInto) {
      if (mergeInto === id) throw badRequest('mergeInto: pick another category');
      const into = await ledger.category(mergeInto).catch(() => {
        throw badRequest('mergeInto: no such category');
      });
      if (isTransferCategory(into)) throw badRequest('mergeInto: Transfer In / Out cannot take other categories');
      if (into.type !== cat.type) throw badRequest(`mergeInto: «${into.name}» is an ${into.type} category`);
      await ledger.mergeCategory(id, mergeInto);
      return c.body(null, 204);
    }
    const used = await ledger.categoryUsage(id);
    if (used.transactions + used.scheduled + used.wishes > 0 || used.budget) {
      throw conflict('category_in_use', 'Transactions, scheduled payments, wishes or a budget use this category: delete it with ?mergeInto=<category id>', used);
    }
    await ledger.data.delete(C.CATEGORIES, id);
    return c.body(null, 204);
  });

  return r;
}
