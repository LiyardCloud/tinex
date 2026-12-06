import { Hono } from 'hono';
import { requireFirebaseCaller, type AuthEnv } from '../auth';
import { sendToUser, type PushSender } from './send';
import { parseSubscription, type PushStore } from './store';

export interface PushDeps {
  store: PushStore;
  send: PushSender;
  publicKey: string;
}

/** The test message: proves this device receives Tinex notifications. */
export const TEST_MESSAGE = { title: 'Tinex', body: 'Notifications are on. This is how they will look.', url: '/settings', tag: 'test' };

/**
 * /v1/push (TNX-128): the app's Settings subscribe this device, unsubscribe it and send a test. Only the signed-in app
 * may call it. `push` is null when the server has no VAPID keys: every route answers 503.
 */
export function pushRoutes(push: PushDeps | null): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();
  r.use('*', requireFirebaseCaller);
  r.use('*', async (c, next) => {
    if (!push) return c.json({ error: 'unavailable', message: 'Notifications are not set up on this server' }, 503);
    await next();
  });

  r.get('/key', (c) => c.json({ publicKey: push!.publicKey }));

  r.post('/subscriptions', async (c) => {
    const input = parseSubscription(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ error: 'bad_request', message: input }, 400);
    return c.json({ id: await push!.store.save(c.var.caller.uid, input) }, 201);
  });

  r.delete('/subscriptions', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { endpoint?: unknown } | null;
    if (typeof body?.endpoint !== 'string') return c.json({ error: 'bad_request', message: 'endpoint: the subscription to remove' }, 400);
    await push!.store.remove(c.var.caller.uid, body.endpoint);
    return c.body(null, 204);
  });

  r.post('/test', async (c) => c.json(await sendToUser(push!.store, push!.send, c.var.caller.uid, TEST_MESSAGE)));

  return r;
}
