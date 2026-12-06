import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { Firestore } from 'firebase-admin/firestore';
import { APP_VERSION } from '@/shared/config/version';
import { requireAuth, requireScopeForMethod, type AuthEnv, type Caller, type VerifyIdToken } from './auth';
import { log } from './log';
import { ClientRegistry, type ResolveHost } from './oauth/clients';
import { Confirmations } from './mcp/confirm';
import { mcpRoutes } from './mcp/routes';
import type { CallApi } from './mcp/server';
import { connectedAppRoutes, consentRoutes, MCP_PATH, oauthRoutes, publicOrigin, requireOAuth } from './oauth/routes';
import { OAuthStore } from './oauth/store';
import { pushRoutes } from './push/routes';
import { type PushSender, type VapidConfig, webPushSender } from './push/send';
import { PushStore } from './push/store';
import { DOCS_HTML, openApiSpec } from './openapi';
import { RateLimiter } from './rate-limit';
import { ratesSource, type RatesSource } from './rates';
import { TokenStore } from './tokens';
import { accountRoutes } from './v1/accounts';
import { analyticsRoutes } from './v1/analytics';
import { bankNotificationRoutes } from './v1/bank-notifications';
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
  /** Public address of the API for /openapi.json and the OAuth issuer (default: the request's origin). */
  publicUrl?: string;
  /** The Tinex app, where /connect asks for consent (default TINEX_APP_URL, else production). */
  appUrl?: string;
  /** Fetches OAuth client metadata documents (tests stub it). */
  clientFetch?: typeof fetch;
  /** Resolves the host of a client metadata document before it is fetched (tests stub it). */
  clientResolve?: ResolveHost;
  /** Web push keys (TNX-128); null: /v1/push answers 503. */
  vapid?: VapidConfig | null;
  /** Sends a push message (tests stub it; default: web-push with `vapid`). */
  pushSender?: PushSender;
  /** Transactions kept between requests; the notification checks share it (default: a new one). */
  txCache?: TransactionsCache;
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

/** The data of the public API: mounted on /v1 (behind auth) and called by the MCP tools. */
function dataRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();
  r.route('/summary', summaryRoutes(deps));
  r.route('/analytics', analyticsRoutes(deps));
  r.route('/accounts', accountRoutes(deps));
  r.route('/transactions', transactionRoutes(deps));
  r.route('/transfers', transferRoutes(deps));
  r.route('/categories', categoryRoutes(deps));
  r.route('/budgets', budgetRoutes(deps));
  r.route('/scheduled', scheduledRoutes(deps));
  r.route('/wishlists', wishlistRoutes(deps));
  r.route('/bank-notifications', bankNotificationRoutes(deps));
  return r;
}

function onError(err: Error, c: Context) {
  if (err instanceof ApiError) return c.json(errorBody(err), err.status);
  // Firestore out of its daily quota (RESOURCE_EXHAUSTED) or unreachable (UNAVAILABLE): not our bug, try later.
  const code = (err as { code?: unknown }).code;
  if (code === 8 || code === 14) {
    log('warn', 'firestore unavailable', { method: c.req.method, path: c.req.path, code: Number(code) });
    return c.json({ error: 'unavailable', message: 'Data is unavailable right now, try again later' }, 503, { 'Retry-After': '600' });
  }
  log('error', 'unhandled', { method: c.req.method, path: c.req.path, error: err.message });
  return c.json({ error: 'internal', message: 'Something went wrong' }, 500);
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
  appUrl = process.env.TINEX_APP_URL || 'https://tinex.liyard.cloud',
  clientFetch = fetch,
  clientResolve,
  vapid = null,
  pushSender,
  txCache = new TransactionsCache(),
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
    return c.json(openApiSpec(publicOrigin(c, publicUrl)));
  });
  app.get('/docs', (c) => c.html(DOCS_HTML));

  // The API is called from the browser (Settings) and from scripts. Auth is a Bearer header, never a cookie, so any
  // origin may call it: a page cannot send the user's token without having it.
  app.use('/v1/*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 600 }));

  // MCP clients run in browsers too: they must be able to read the 401 challenge.
  app.use(MCP_PATH, cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type', 'MCP-Protocol-Version', 'Mcp-Session-Id'], allowMethods: ['GET', 'POST', 'DELETE'], exposeHeaders: ['WWW-Authenticate', 'Mcp-Session-Id'], maxAge: 600 }));

  if (db) {
    const tokens = new TokenStore(db);
    const ipLimiter = new RateLimiter(ipRateLimit, 60_000);
    const oauth = new OAuthStore(db);
    // OAuth has its own per-address budget: a client connecting must not eat into the API's.
    app.route('/', oauthRoutes({ store: oauth, clients: new ClientRegistry(db, clientFetch, clientResolve), appUrl, publicUrl, ipLimiter: new RateLimiter(ipRateLimit, 60_000) }));

    const v1 = new Hono<AuthEnv>();
    v1.use('*', requireAuth({ tokens, verifyIdToken: verifyIdToken ?? noIdTokens, limiter: new RateLimiter(rateLimit, 60_000), ipLimiter }));
    v1.use('*', requireScopeForMethod);
    v1.get('/me', (c) => {
      const { uid, kind, scope } = c.var.caller;
      return c.json({ uid, kind, scope });
    });
    v1.route('/tokens', tokenRoutes(tokens));
    v1.route('/connect', consentRoutes(oauth, publicUrl));
    v1.route('/connected-apps', connectedAppRoutes(oauth));
    v1.route('/push', pushRoutes(vapid ? { store: new PushStore(db), send: pushSender ?? webPushSender(vapid), publicKey: vapid.publicKey } : null));
    const deps: V1Deps = { db, rates, now, txCache };
    const data = dataRoutes(deps);
    v1.route('/', data);
    app.route('/v1', v1);

    // MCP tools call the same /v1 routes inside the process, as the caller /mcp already identified.
    const internal = new Hono<AuthEnv & { Bindings: { caller: Caller } }>();
    internal.use('*', async (c, next) => {
      c.set('caller', c.env.caller);
      await next();
    });
    internal.use('*', requireScopeForMethod);
    internal.route('/v1', data);
    internal.notFound((c) => c.json({ error: 'not_found', message: 'No such endpoint' }, 404));
    internal.onError(onError);
    const callApi: CallApi = async (caller, call) => {
      const url = new URL(call.path, 'http://tinex.internal');
      for (const [k, v] of Object.entries(call.query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, v instanceof Date ? v.toISOString() : String(v));
      const res = await internal.request(
        url.toString(),
        { method: call.method, headers: { 'Content-Type': 'application/json' }, ...(call.body ? { body: JSON.stringify(call.body) } : {}) },
        { caller },
      );
      const body = await res.text();
      return { status: res.status, body: body ? JSON.parse(body) : null };
    };
    const mcp = new Hono<AuthEnv>();
    mcp.use('*', requireOAuth({ store: oauth, tokens, publicUrl }));
    mcp.route('/', mcpRoutes({ callApi, confirmations: new Confirmations(), limiter: new RateLimiter(rateLimit, 60_000) }));
    app.route(MCP_PATH, mcp);
  } else {
    app.all('/v1/*', (c) => c.json({ error: 'unavailable', message: 'Server is starting, try again shortly' }, 503));
    app.all('/oauth/*', (c) => c.json({ error: 'temporarily_unavailable', error_description: 'Server is starting, try again shortly' }, 503));
    app.all(MCP_PATH, (c) => c.json({ error: 'unavailable', message: 'Server is starting, try again shortly' }, 503));
  }

  app.notFound((c) => c.json({ error: 'not_found', message: 'No such endpoint' }, 404));

  app.onError(onError);

  return app;
}
