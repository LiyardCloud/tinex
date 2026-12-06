import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Firestore } from 'firebase-admin/firestore';
import { APP_VERSION } from '@/shared/config/version';
import { requireAuth, requireScopeForMethod, type AuthEnv, type VerifyIdToken } from './auth';
import { log } from './log';
import { DOCS_HTML, openApiSpec } from './openapi';
import { RateLimiter } from './rate-limit';
import { ratesSource, type RatesSource } from './rates';
import { TokenStore } from './tokens';
import { accountRoutes } from './v1/accounts';
import { budgetRoutes } from './v1/budgets';
import { categoryRoutes } from './v1/categories';
import type { V1Deps } from './v1/deps';
import { ApiError, errorBody } from './v1/http';
import { scheduledRoutes } from './v1/scheduled';
import { summaryRoutes } from './v1/summary';
import { tokenRoutes } from './v1/tokens';
import { transactionRoutes } from './v1/transactions';
import { transferRoutes } from './v1/transfers';
import { TransactionsCache } from './v1/tx-cache';
import { wishlistRoutes } from './v1/wishlists';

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
  /** Exchange rates for the numbers (default: provider / app / fallback table, see rates.ts). */
  rates?: RatesSource;
  /** The moment numbers are computed for (tests pin it). */
  now?: () => Date;
  /** Public address of the API for /openapi.json (default: the request's origin). */
  publicUrl?: string;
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

export function createApp({
  db,
  version,
  commit,
  startedAt = Date.now(),
  verifyIdToken = null,
  rateLimit = 120,
  ipRateLimit = 600,
  rates = ratesSource(),
  now = () => new Date(),
  publicUrl,
}: AppDeps): Hono {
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

  // API description and its page: public, no data.
  app.get('/openapi.json', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    // Behind nginx the request reaches us as http: the scheme the client used comes in X-Forwarded-Proto.
    const url = new URL(c.req.url);
    const proto = c.req.header('x-forwarded-proto')?.split(',')[0].trim();
    if (proto === 'https' || proto === 'http') url.protocol = `${proto}:`;
    return c.json(openApiSpec(publicUrl ?? url.origin));
  });
  app.get('/docs', (c) => c.html(DOCS_HTML));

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
    const deps: V1Deps = { db, rates, now, txCache: new TransactionsCache() };
    v1.route('/summary', summaryRoutes(deps));
    v1.route('/accounts', accountRoutes(deps));
    v1.route('/transactions', transactionRoutes(deps));
    v1.route('/transfers', transferRoutes(deps));
    v1.route('/categories', categoryRoutes(deps));
    v1.route('/budgets', budgetRoutes(deps));
    v1.route('/scheduled', scheduledRoutes(deps));
    v1.route('/wishlists', wishlistRoutes(deps));
    app.route('/v1', v1);
  } else {
    app.all('/v1/*', (c) => c.json({ error: 'unavailable', message: 'Server is starting, try again shortly' }, 503));
  }

  app.notFound((c) => c.json({ error: 'not_found', message: 'No such endpoint' }, 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json(errorBody(err), err.status);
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
