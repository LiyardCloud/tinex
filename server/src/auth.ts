import type { Context, MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { ApiTokenScope } from '@/core/models';
import { log } from './log';
import type { RateLimiter } from './rate-limit';
import { looksLikeOAuthAccessToken } from './oauth/store';
import { looksLikeApiToken, type TokenStore } from './tokens';

/** Who is calling. Every handler reads data through `UserData(db, caller.uid)`, never with a uid from the request. */
export interface Caller {
  uid: string;
  /** firebase: the app itself (a Firebase ID token, full access); token: a personal API token; oauth: a connected app on /mcp. */
  kind: 'firebase' | 'token' | 'oauth';
  scope: ApiTokenScope;
  /** API token id (its hash); absent for Firebase callers. */
  tokenId?: string;
  /** OAuth connection id; only for `oauth` callers. */
  grantId?: string;
}

export type AuthEnv = { Variables: { caller: Caller } };

/** Checks a Firebase ID token; resolves to the uid. Injected so tests and the emulator use the same path. */
export type VerifyIdToken = (token: string) => Promise<{ uid: string }>;

export const unauthorized = (c: Context, message = 'Sign in or pass a valid API token') =>
  c.json({ error: 'unauthorized', message }, 401, { 'WWW-Authenticate': 'Bearer' });

/**
 * `Authorization: Bearer <token>`: a personal API token (`tnx_…`) or a Firebase ID token. Missing, unknown, revoked
 * or expired → 401. Rate limits (429): per address before the lookup, per caller after it. Sets `caller`.
 */
export function requireAuth(deps: { tokens: TokenStore; verifyIdToken: VerifyIdToken; limiter: RateLimiter; ipLimiter: RateLimiter }): MiddlewareHandler<AuthEnv> {
  return createMiddleware<AuthEnv>(async (c, next) => {
    // Per address first, before any token lookup: guessing tokens must not burn the Firestore read quota.
    // X-Real-IP is set by nginx (server/deploy/nginx.conf); the server listens on 127.0.0.1 only.
    const ipRate = deps.ipLimiter.hit(`ip:${c.req.header('X-Real-IP') ?? 'local'}`);
    if (!ipRate.ok) {
      return c.json({ error: 'rate_limited', message: 'Too many requests, try again shortly' }, 429, { 'Retry-After': String(ipRate.resetIn) });
    }
    const header = c.req.header('Authorization') ?? '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) return unauthorized(c);
    const token = match[1];

    // OAuth tokens are issued for the MCP server only (audience check): /v1 takes API tokens and Firebase sign-ins.
    if (looksLikeOAuthAccessToken(token)) return unauthorized(c, 'OAuth tokens work only with /mcp; use an API token here');

    let caller: Caller;
    if (looksLikeApiToken(token)) {
      const check = await deps.tokens.check(token);
      if (!check.ok) {
        log('warn', 'api token refused', { reason: check.reason });
        return unauthorized(c, check.reason === 'unknown' ? 'Unknown API token' : `API token ${check.reason}`);
      }
      caller = { uid: check.doc.userId, kind: 'token', scope: check.doc.scope, tokenId: check.id };
      await deps.tokens.touch(check.id, check.doc);
    } else {
      try {
        const { uid } = await deps.verifyIdToken(token);
        caller = { uid, kind: 'firebase', scope: 'write' };
      } catch {
        return unauthorized(c, 'Sign-in expired or invalid');
      }
    }

    const rate = deps.limiter.hit(caller.tokenId ?? `uid:${caller.uid}`);
    c.header('RateLimit-Limit', String(deps.limiter.limit));
    c.header('RateLimit-Remaining', String(rate.remaining));
    c.header('RateLimit-Reset', String(rate.resetIn));
    if (!rate.ok) {
      return c.json({ error: 'rate_limited', message: 'Too many requests, try again shortly' }, 429, { 'Retry-After': String(rate.resetIn) });
    }

    c.set('caller', caller);
    await next();
  });
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Write methods need write access: a read-only API token gets 403. */
export const requireScopeForMethod: MiddlewareHandler<AuthEnv> = createMiddleware<AuthEnv>(async (c, next) => {
  if (!READ_METHODS.has(c.req.method) && c.var.caller.scope !== 'write') {
    return c.json({ error: 'forbidden', message: 'This API token is read-only' }, 403);
  }
  await next();
});

/** Managing API tokens needs the signed-in app: an API token cannot mint or revoke tokens. */
export const requireFirebaseCaller: MiddlewareHandler<AuthEnv> = createMiddleware<AuthEnv>(async (c, next) => {
  if (c.var.caller.kind !== 'firebase') {
    return c.json({ error: 'forbidden', message: 'API tokens are managed in the Tinex app (Settings)' }, 403);
  }
  await next();
});
