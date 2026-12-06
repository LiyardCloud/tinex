import { Hono } from 'hono';
import type { ApiTokenScope, CreateApiTokenInput } from '@/core/models';
import { requireFirebaseCaller, type AuthEnv } from '../auth';
import { MAX_ACTIVE_TOKENS, type TokenStore } from '../tokens';

const SCOPES: readonly ApiTokenScope[] = ['read', 'write'];

/** Checks a create body; returns the input or a message for the 400. */
export function parseCreateToken(body: unknown): CreateApiTokenInput | string {
  if (!body || typeof body !== 'object') return 'Send a JSON body';
  const b = body as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!name || name.length > 60) return 'Name: 1–60 characters';
  if (!SCOPES.includes(b.scope as ApiTokenScope)) return 'Scope: read or write';
  const days = b.expiresInDays;
  if (days !== null && !(Number.isInteger(days) && (days as number) >= 1 && (days as number) <= 3650)) {
    return 'expiresInDays: whole days 1–3650, or null for no expiry';
  }
  return { name, scope: b.scope as ApiTokenScope, expiresInDays: days as number | null };
}

/** /v1/tokens: list, create (the token is in this one answer only), revoke. Only the signed-in app may call it. */
export function tokenRoutes(tokens: TokenStore): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();
  r.use('*', requireFirebaseCaller);

  r.get('/', async (c) => c.json({ tokens: await tokens.list(c.var.caller.uid) }));

  r.post('/', async (c) => {
    const input = parseCreateToken(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ error: 'bad_request', message: input }, 400);
    const active = await tokens.list(c.var.caller.uid);
    if (active.length >= MAX_ACTIVE_TOKENS) {
      return c.json({ error: 'too_many_tokens', message: `Up to ${MAX_ACTIVE_TOKENS} active tokens; revoke one first` }, 409);
    }
    return c.json(await tokens.create(c.var.caller.uid, input), 201);
  });

  r.delete('/:id', async (c) => {
    const ok = await tokens.revoke(c.var.caller.uid, c.req.param('id'));
    return ok ? c.body(null, 204) : c.json({ error: 'not_found', message: 'No such token' }, 404);
  });

  return r;
}
