import { Hono } from 'hono';
import type { Firestore } from 'firebase-admin/firestore';
import { APP_VERSION } from '@/shared/config/version';
import { log } from './log';

export interface AppDeps {
  /** Firestore, or null when the process could not create it (readiness then fails). */
  db: Firestore | null;
  version: string;
  commit: string;
  startedAt?: number;
}

/** Read-only probe: Firestore answers a one-document query. No user data is read or returned. */
async function firestoreReady(db: Firestore | null): Promise<boolean> {
  if (!db) return false;
  try {
    await db.collection('_health').limit(1).get();
    return true;
  } catch (err) {
    log('warn', 'firestore not ready', { error: (err as Error).message });
    return false;
  }
}

export function createApp({ db, version, commit, startedAt = Date.now() }: AppDeps): Hono {
  const app = new Hono();

  app.use('*', async (c, next) => {
    const t0 = Date.now();
    await next();
    log('info', 'request', { method: c.req.method, path: c.req.path, status: c.res.status, ms: Date.now() - t0 });
  });

  app.get('/health', (c) =>
    c.json({
      status: 'ok',
      server: version,
      commit,
      app: APP_VERSION,
      uptime: Math.round((Date.now() - startedAt) / 1000),
    }),
  );

  app.get('/ready', async (c) => {
    const ok = await firestoreReady(db);
    return c.json({ status: ok ? 'ok' : 'unavailable', firestore: ok }, ok ? 200 : 503);
  });

  app.notFound((c) => c.json({ error: 'not_found', message: 'No such endpoint' }, 404));

  app.onError((err, c) => {
    log('error', 'unhandled', { method: c.req.method, path: c.req.path, error: err.message });
    return c.json({ error: 'internal', message: 'Something went wrong' }, 500);
  });

  return app;
}
