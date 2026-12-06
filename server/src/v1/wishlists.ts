import { Hono } from 'hono';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { WishStatus } from '@/core/models';
import { wishStatus } from '@/modules/finance';
import { wishCategoryId } from '@/modules/wishlists/logic';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { AuthEnv } from '../auth';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, notFound, parseBody } from './http';
import { defined, type Ledger } from './ledger';
import { wishJson, wishlistJson } from './map';
import { wishCreate, wishlistCreate, wishlistUpdate, wishUpdate } from './schemas';

/** Status fields as the app writes them: `isConfirmed` for the old app, `boughtAt` only while Bought. */
const statusFields = (status: WishStatus, boughtAt?: Date) => ({
  status,
  isConfirmed: status !== 'wish',
  boughtAt: status === 'bought' ? Timestamp.fromDate(boughtAt ?? new Date()) : null,
});

async function getList(ledger: Ledger, id: string) {
  const d = await ledger.data.get(C.WISHLISTS, id);
  if (!d) throw notFound('wishlist');
  return d;
}

async function getWish(ledger: Ledger, listId: string, id: string) {
  const d = await ledger.data.get(C.WISHLIST_ITEMS, id);
  if (!d || d.wishlistId !== listId) throw notFound('wish');
  return d;
}

/**
 * /v1/wishlists — lists, and their wishes under /v1/wishlists/{id}/items. Deleting a list deletes its wishes.
 * A new wish gets the «Shopping» category the old app requires (the app does the same; v2 does not show it).
 */
export function wishlistRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const lists = await ledgerOf(deps, c).data.list(C.WISHLISTS);
    return c.json(list(lists.map(wishlistJson).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))));
  });

  r.get('/:id', async (c) => c.json(wishlistJson(await getList(ledgerOf(deps, c), c.req.param('id')))));

  r.post('/', async (c) => {
    const body = await parseBody(c, wishlistCreate);
    const ledger = ledgerOf(deps, c);
    const now = Timestamp.now();
    const id = await ledger.data.create(C.WISHLISTS, { ...defined(body), description: body.description ?? '', createdAt: now, updatedAt: now });
    return c.json(wishlistJson(await getList(ledger, id)), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, wishlistUpdate);
    const ledger = ledgerOf(deps, c);
    if (!(await ledger.data.update(C.WISHLISTS, id, { ...defined(body), updatedAt: Timestamp.now() }))) throw notFound('wishlist');
    return c.json(wishlistJson(await getList(ledger, id)));
  });

  r.delete('/:id', async (c) => {
    const ledger = ledgerOf(deps, c);
    const id = c.req.param('id');
    await getList(ledger, id);
    await ledger.deleteWishlist(id);
    return c.body(null, 204);
  });

  /* ---------- wishes ---------- */

  r.get('/:id/items', async (c) => {
    const ledger = ledgerOf(deps, c);
    const id = c.req.param('id');
    await getList(ledger, id);
    return c.json(list((await ledger.wishes(id)).map(wishJson)));
  });

  r.get('/:id/items/:itemId', async (c) => {
    const ledger = ledgerOf(deps, c);
    await getList(ledger, c.req.param('id'));
    return c.json(wishJson(await getWish(ledger, c.req.param('id'), c.req.param('itemId'))));
  });

  r.post('/:id/items', async (c) => {
    const listId = c.req.param('id');
    const body = await parseBody(c, wishCreate);
    const ledger = ledgerOf(deps, c);
    await getList(ledger, listId);
    const now = Timestamp.now();
    const id = await ledger.data.create(C.WISHLIST_ITEMS, {
      wishlistId: listId,
      name: body.name,
      amount: body.amount,
      currency: body.currency,
      categoryId: wishCategoryId(await ledger.categories()),
      ...statusFields(body.status, body.boughtAt),
      ...(body.url ? { url: body.url } : {}),
      addedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    return c.json(wishJson(await getWish(ledger, listId, id)), 201);
  });

  r.patch('/:id/items/:itemId', async (c) => {
    const listId = c.req.param('id');
    const itemId = c.req.param('itemId');
    const body = await parseBody(c, wishUpdate);
    const ledger = ledgerOf(deps, c);
    await getList(ledger, listId);
    const current = await getWish(ledger, listId, itemId);
    const { status, boughtAt, url, wishlistId, ...rest } = body;
    const patch: Record<string, unknown> = { ...defined(rest), updatedAt: Timestamp.now() };
    // Bought again without a date keeps the day it was bought.
    const keepDate = status === 'bought' && !boughtAt && wishStatus({ status: current.status, isConfirmed: current.isConfirmed }) === 'bought' && current.boughtAt;
    if (status) Object.assign(patch, statusFields(status, boughtAt), keepDate ? { boughtAt: current.boughtAt } : {});
    else if (boughtAt) throw badRequest('boughtAt: send it with status «bought»');
    if (url !== undefined) patch.url = url === '' ? FieldValue.delete() : url;
    if (wishlistId && wishlistId !== listId) {
      await getList(ledger, wishlistId).catch(() => {
        throw badRequest('wishlistId: no such wishlist');
      });
      patch.wishlistId = wishlistId;
    }
    await ledger.data.update(C.WISHLIST_ITEMS, itemId, patch);
    return c.json(wishJson(await getWish(ledger, (patch.wishlistId as string) ?? listId, itemId)));
  });

  r.delete('/:id/items/:itemId', async (c) => {
    const ledger = ledgerOf(deps, c);
    const listId = c.req.param('id');
    const itemId = c.req.param('itemId');
    await getList(ledger, listId);
    await getWish(ledger, listId, itemId);
    await ledger.data.delete(C.WISHLIST_ITEMS, itemId);
    return c.body(null, 204);
  });

  return r;
}
