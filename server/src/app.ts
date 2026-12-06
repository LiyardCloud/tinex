import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Firestore } from 'firebase-admin/firestore';
import { APP_VERSION } from '@/shared/config/version';
import { requireAuth, requireScopeForMethod, type AuthEnv, type VerifyIdToken } from './auth';
import { log } from './log';
import { RateLimiter } from './rate-limit';
import { TokenStore } from './tokens';
import { tokenRoutes } from './v1/tokens';

export interface AppDeps {
  /** Firestore, or null when the process could not create it (readiness then fails). */
  db: Firestore | null;
  version: string;
  commit: string;
  startedAt?: number;
  /** Checks Firebase ID tokens (firebase-admin auth); null: only API tokens are accepted. */
  verifyIdToken?: VerifyIdToken | null;
  /** Requests per minute per caller (default 120). */
  rateLimit?: number;
  /** Requests per minute per client address, checked before any token lookup (default 600). */
  ipRateLimit?: number;
}

/** Answers every /v1 request when Firestore is unavailable: nothing can be authorised. */
const noIdTokens: VerifyIdToken = async () => {
  throw new Error('Firebase ID tokens are not accepted');
};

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

export function createApp({ db, version, commit, startedAt = Date.now(), verifyIdToken = null, rateLimit = 120, ipRateLimit = 600 }: AppDeps): Hono {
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

  // The API is called from the browser (Settings) and from scripts. Auth is a Bearer header, never a cookie, so any
  // origin may call it: a page cannot send the user's token without having it.
  app.use('/v1/*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 600 }));

  if (db) {
    const tokens = new TokenStore(db);
    const v1 = new Hono<AuthEnv>();
    v1.use('*', requireAuth({ tokens, verifyIdToken: verifyIdToken ?? noIdTokens, limiter: new RateLimiter(rateLimit, 60_000), ipLimiter: new RateLimiter(ipRateLimit, 60_000) }));
    v1.use('*', requireScopeForMethod);
    v1.get('/me', (c) => {
      const { uid, kind, scope } = c.var.caller;
      return c.json({ uid, kind, scope });
    });
    v1.route('/tokens', tokenRoutes(tokens));
    app.route('/v1', v1);
  } else {
    app.all('/v1/*', (c) => c.json({ error: 'unavailable', message: 'Server is starting, try again shortly' }, 503));
  }

  app.notFound((c) => c.json({ error: 'not_found', message: 'No such endpoint' }, 404));

  app.onError((err, c) => {
    // Firestore out of its daily quota (RESOURCE_EXHAUSTED) or unreachable (UNAVAILABLE): not our bug, try later.
    const code = (err as { code?: unknown }).code;
    if (code === 8 || code === 14) {
      log('warn', 'firestore unavailable', { method: c.req.method, path: c.req.path, code: Number(code) });
      return c.json({ error: 'unavailable', message: 'Data is unavailable right now, try again later' }, 503, { 'Retry-After': '600' });
    }
    log('error', 'unhandled', { method: c.req.method, path: c.req.path, error: err.message });
    return c.json({ error: 'internal', message: 'Something went wrong' }, 500);
  });

  return app;
}
