import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import type { ApiTokenScope, OAuthConsentRequest } from '@/core/models';
import { requireFirebaseCaller, type AuthEnv } from '../auth';
import { looksLikeApiToken, type TokenStore } from '../tokens';
import { log } from '../log';
import type { RateLimiter } from '../rate-limit';
import { redirectAllowed, type ClientRegistry } from './clients';
import { validChallenge, validVerifier } from './pkce';
import { OAuthError, looksLikeOAuthAccessToken, scopeOf, type OAuthStore } from './store';

export const SCOPES = ['read', 'write'] as const;
/** Path of the MCP server (TNX-116): the one resource OAuth tokens are issued for. */
export const MCP_PATH = '/mcp';

/** The address clients use: behind nginx the request arrives as http, the scheme comes in X-Forwarded-Proto. */
export function publicOrigin(c: Context, publicUrl?: string): string {
  if (publicUrl) return publicUrl.replace(/\/$/, '');
  const url = new URL(c.req.url);
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0].trim();
  if (proto === 'https' || proto === 'http') url.protocol = `${proto}:`;
  return url.origin;
}

const sameResource = (a: string, b: string) => a.replace(/\/$/, '') === b.replace(/\/$/, '');

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Errors before the client and its redirect address are known can't go back to the client: a plain page. */
const errorPage = (c: Context, message: string) =>
  c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Can't connect — Tinex</title><link rel="icon" href="data:,"></head>` +
      `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.25rem">This app can't connect to Tinex</h1><p>${escapeHtml(message)}</p><p style="color:#666">Go back to the app and try connecting again.</p></body></html>`,
    400,
  );

const tokenError = (c: Context, err: OAuthError) =>
  c.json({ error: err.error, error_description: err.description }, err.status, { 'Cache-Control': 'no-store', Pragma: 'no-cache' });

/** Form fields of a token / revoke request (application/x-www-form-urlencoded, RFC 6749). */
async function formOf(c: Context): Promise<Record<string, string>> {
  const body = await c.req.parseBody().catch(() => ({}));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(body)) if (typeof v === 'string') out[k] = v;
  return out;
}

export interface OAuthDeps {
  store: OAuthStore;
  clients: ClientRegistry;
  /** The Tinex app, where /connect shows the consent screen. */
  appUrl: string;
  publicUrl?: string;
  ipLimiter: RateLimiter;
}

/**
 * Public OAuth endpoints (MCP authorization, spec 2026-07-28): Protected Resource Metadata (RFC 9728), Authorization
 * Server Metadata (RFC 8414), /oauth/authorize (PKCE S256, `resource` per RFC 8707), /oauth/token (code, refresh),
 * /oauth/revoke (RFC 7009), /oauth/register (RFC 7591).
 */
export function oauthRoutes(deps: OAuthDeps): Hono {
  const r = new Hono();
  const origin = (c: Context) => publicOrigin(c, deps.publicUrl);

  // Browser-based clients read metadata and call the token endpoint cross-origin; no cookies are involved.
  r.use('/.well-known/*', cors({ origin: '*', allowMethods: ['GET'] }));
  r.use('/oauth/*', cors({ origin: '*', allowHeaders: ['Content-Type', 'Authorization', 'MCP-Protocol-Version'], allowMethods: ['GET', 'POST'], maxAge: 600 }));
  r.use('/oauth/*', async (c, next) => {
    const hit = deps.ipLimiter.hit(`oauth:${c.req.header('X-Real-IP') ?? 'local'}`);
    if (!hit.ok) return c.json({ error: 'slow_down', error_description: 'Too many requests, try again shortly' }, 429, { 'Retry-After': String(hit.resetIn) });
    await next();
  });

  const resourceMetadata = (c: Context) => {
    const o = origin(c);
    return c.json({
      resource: `${o}${MCP_PATH}`,
      authorization_servers: [o],
      scopes_supported: SCOPES,
      bearer_methods_supported: ['header'],
      resource_name: 'Tinex',
      resource_documentation: `${o}/docs`,
    });
  };
  r.get(`/.well-known/oauth-protected-resource${MCP_PATH}`, resourceMetadata);
  r.get('/.well-known/oauth-protected-resource', resourceMetadata);

  r.get('/.well-known/oauth-authorization-server', (c) => {
    const o = origin(c);
    return c.json({
      issuer: o,
      authorization_endpoint: `${o}/oauth/authorize`,
      token_endpoint: `${o}/oauth/token`,
      registration_endpoint: `${o}/oauth/register`,
      revocation_endpoint: `${o}/oauth/revoke`,
      scopes_supported: SCOPES,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
      service_documentation: `${o}/docs`,
    });
  });

  r.get('/oauth/authorize', async (c) => {
    const q = c.req.query();
    const found = await deps.clients.lookup(q.client_id ?? '');
    if (!found.ok) return errorPage(c, found.reason);
    const client = found.client;
    // Without redirect_uri only a client with a single address is unambiguous (OAuth 2.1 §2.3.1).
    const redirectUri = q.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : '');
    if (!redirectAllowed(client.redirectUris, redirectUri)) return errorPage(c, 'The redirect address is not registered for this app.');

    // From here on errors go back to the client.
    const back = (error: string, description: string) => {
      const u = new URL(redirectUri);
      u.searchParams.set('error', error);
      u.searchParams.set('error_description', description);
      if (q.state) u.searchParams.set('state', q.state);
      u.searchParams.set('iss', origin(c));
      return c.redirect(u.toString(), 302);
    };
    if (q.response_type !== 'code') return back('unsupported_response_type', 'response_type must be code');
    if (q.code_challenge_method !== 'S256' || !validChallenge(q.code_challenge ?? '')) return back('invalid_request', 'PKCE is required: code_challenge with code_challenge_method S256');
    const asked = (q.scope ?? 'read write').split(' ').filter(Boolean);
    if (asked.length === 0 || asked.some((s) => !(SCOPES as readonly string[]).includes(s))) return back('invalid_scope', 'scope: read and/or write');
    const resource = `${origin(c)}${MCP_PATH}`;
    if (q.resource && !sameResource(q.resource, resource)) return back('invalid_target', `resource must be ${resource}`);

    const id = await deps.store.createRequest(client, { redirectUri, state: q.state ?? null, codeChallenge: q.code_challenge, scope: scopeOf(asked.join(' ')), resource });
    const consent = new URL('/connect', deps.appUrl);
    consent.searchParams.set('request', id);
    return c.redirect(consent.toString(), 302);
  });

  r.post('/oauth/token', async (c) => {
    const f = await formOf(c);
    try {
      if (!f.client_id) throw new OAuthError('invalid_client', 'client_id is required', 401);
      if (f.grant_type === 'authorization_code') {
        if (!f.code || !f.code_verifier) throw new OAuthError('invalid_request', 'code and code_verifier are required');
        if (!validVerifier(f.code_verifier)) throw new OAuthError('invalid_grant', 'code_verifier: 43–128 unreserved characters');
        const tokens = await deps.store.exchangeCode({ code: f.code, clientId: f.client_id, redirectUri: f.redirect_uri ?? null, verifier: f.code_verifier, resource: f.resource ?? null });
        return c.json(tokens, 200, { 'Cache-Control': 'no-store', Pragma: 'no-cache' });
      }
      if (f.grant_type === 'refresh_token') {
        if (!f.refresh_token) throw new OAuthError('invalid_request', 'refresh_token is required');
        const tokens = await deps.store.refresh({ refreshToken: f.refresh_token, clientId: f.client_id, scope: f.scope ?? null, resource: f.resource ?? null });
        return c.json(tokens, 200, { 'Cache-Control': 'no-store', Pragma: 'no-cache' });
      }
      throw new OAuthError('unsupported_grant_type', 'grant_type: authorization_code or refresh_token');
    } catch (err) {
      if (err instanceof OAuthError) {
        log('warn', 'oauth token refused', { grant: f.grant_type, error: err.error });
        return tokenError(c, err);
      }
      throw err;
    }
  });

  r.post('/oauth/revoke', async (c) => {
    const f = await formOf(c);
    if (!f.token) return tokenError(c, new OAuthError('invalid_request', 'token is required'));
    await deps.store.revokeToken(f.token, f.client_id ?? null);
    // RFC 7009 §2.2: the same answer whether the token was known or not.
    return c.body(null, 200);
  });

  r.post('/oauth/register', async (c) => {
    const result = await deps.clients.register(await c.req.json().catch(() => null));
    if (!result.ok) return c.json({ error: result.error, error_description: result.description }, 400);
    return c.json(result.answer, 201, { 'Cache-Control': 'no-store' });
  });

  return r;
}

/** /v1/connect — the consent screen of the app (/connect) reads the pending request and sends the answer. */
export function consentRoutes(store: OAuthStore, publicUrl?: string): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();
  r.use('*', requireFirebaseCaller);

  r.get('/requests/:id', async (c) => {
    const req = await store.getRequest(c.req.param('id'));
    if (!req) return c.json({ error: 'not_found', message: 'This request expired or was already answered; connect again from the app' }, 404);
    const body: OAuthConsentRequest = {
      id: c.req.param('id'),
      clientName: req.clientName,
      redirectHost: new URL(req.redirectUri).host,
      clientHost: req.clientHost,
      scope: req.scope,
      alreadyConnected: !!(await store.grantOf(c.var.caller.uid, req.clientId)),
    };
    return c.json(body);
  });

  r.post('/requests/:id', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { allow?: unknown; scope?: unknown } | null;
    if (!body || typeof body.allow !== 'boolean' || (body.scope !== undefined && !(SCOPES as readonly unknown[]).includes(body.scope))) {
      return c.json({ error: 'bad_request', message: 'Send { allow: boolean, scope?: "read" | "write" }' }, 400);
    }
    const redirectTo = await store.decide(c.req.param('id'), c.var.caller.uid, body.allow, body.scope as ApiTokenScope | undefined, publicOrigin(c, publicUrl));
    if (!redirectTo) return c.json({ error: 'not_found', message: 'This request expired or was already answered; connect again from the app' }, 404);
    log('info', 'oauth consent', { allow: body.allow });
    return c.json({ redirectTo });
  });

  return r;
}

/** /v1/connected-apps — Settings «Connected apps»: the list and Disconnect. Only the signed-in app. */
export function connectedAppRoutes(store: OAuthStore): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();
  r.use('*', requireFirebaseCaller);
  r.get('/', async (c) => c.json({ apps: await store.listGrants(c.var.caller.uid) }));
  r.delete('/:id', async (c) => {
    const ok = await store.revokeGrant(c.req.param('id'), c.var.caller.uid);
    return ok ? c.body(null, 204) : c.json({ error: 'not_found', message: 'No such connected app' }, 404);
  });
  return r;
}

/**
 * The MCP endpoint's guard. Accepts an OAuth access token issued for this resource (audience check, no token
 * passthrough) — the Claude connector — or a personal API token (`tnx_…`, TNX-113) — Claude Code and scripts with
 * `Authorization: Bearer`. Firebase ID tokens are not accepted here. Anything else → 401 with the Protected
 * Resource Metadata address (RFC 9728 §5.1), where clients start the flow. Sets `caller`.
 */
export function requireOAuth(deps: { store: OAuthStore; tokens?: TokenStore; publicUrl?: string }): MiddlewareHandler<AuthEnv> {
  return createMiddleware<AuthEnv>(async (c, next) => {
    const o = publicOrigin(c, deps.publicUrl);
    const challenge = (error?: string) =>
      c.json({ error: error ?? 'unauthorized', message: 'Connect Tinex with OAuth or pass an API token' }, 401, {
        'WWW-Authenticate': `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource${MCP_PATH}", scope="read write"${error ? `, error="${error}"` : ''}`,
      });
    const m = /^Bearer\s+(\S+)$/i.exec(c.req.header('Authorization') ?? '');
    if (!m) return challenge();
    if (deps.tokens && looksLikeApiToken(m[1])) {
      const check = await deps.tokens.check(m[1]);
      if (!check.ok) return challenge('invalid_token');
      await deps.tokens.touch(check.id, check.doc);
      c.set('caller', { uid: check.doc.userId, kind: 'token', scope: check.doc.scope, tokenId: check.id });
      return next();
    }
    if (!looksLikeOAuthAccessToken(m[1])) return challenge('invalid_token');
    const check = await deps.store.checkAccess(m[1]);
    if (!check || !sameResource(check.resource, `${o}${MCP_PATH}`)) return challenge('invalid_token');
    await deps.store.touch(check.grantId);
    c.set('caller', { uid: check.userId, kind: 'oauth', scope: check.scope, grantId: check.grantId });
    await next();
  });
}
