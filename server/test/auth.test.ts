import { deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { adminApp, firestore } from '../src/firebase';
import { hashToken, TokenStore } from '../src/tokens';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

// Runs on the Firestore + Auth emulators (scripts/test-server.mjs). ID tokens come from the Auth emulator's REST API.
const cfg = readConfig();
const db = firestore(cfg);
const auth = getAuth(adminApp(cfg));
const verifyIdToken = (t: string) => auth.verifyIdToken(t);
const app = createApp({ db, version: 't', commit: 't', verifyIdToken, rateLimit: 1000 });
const tokens = new TokenStore(db);

async function signUp(): Promise<{ uid: string; idToken: string }> {
  const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `tnx113-${Date.now()}-${Math.random().toString(36).slice(2)}@tinex.test`, password: 'emulator-only', returnSecureToken: true }),
  });
  const body = (await res.json()) as { localId: string; idToken: string };
  return { uid: body.localId, idToken: body.idToken };
}

const call = (path: string, token?: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...(init.headers ?? {}) } });

let a: { uid: string; idToken: string };
beforeAll(async () => {
  a = await signUp();
});

afterAll(async () => {
  await db.terminate();
  await deleteApp(adminApp(cfg));
});

describe('API access', () => {
  it('no token, a malformed header or a bad ID token → 401', async () => {
    expect((await call('/v1/me')).status).toBe(401);
    expect((await call('/v1/me', undefined, { headers: { Authorization: 'Basic abc' } })).status).toBe(401);
    expect((await call('/v1/me', 'not-a-jwt')).status).toBe(401);
    expect((await call('/v1/me', 'tnx_unknown')).status).toBe(401);
  });

  it('a Firebase ID token is the app: full access', async () => {
    const res = await call('/v1/me', a.idToken);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ uid: a.uid, kind: 'firebase', scope: 'write' });
  });

  it('create → the token works, is listed without the secret, and only its hash is stored', async () => {
    const res = await call('/v1/tokens', a.idToken, { method: 'POST', body: JSON.stringify({ name: 'Script', scope: 'read', expiresInDays: 30 }) });
    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created.token).toMatch(/^tnx_[A-Za-z0-9_-]{43}$/);
    expect(created.id).toBe(hashToken(created.token));

    const me = await call('/v1/me', created.token);
    expect(await me.json()).toEqual({ uid: a.uid, kind: 'token', scope: 'read' });

    const list = await (await call('/v1/tokens', a.idToken)).json();
    const listed = list.tokens.find((t: { id: string }) => t.id === created.id);
    expect(listed).toMatchObject({ name: 'Script', scope: 'read', prefix: created.token.slice(0, 8) });
    expect(JSON.stringify(list)).not.toContain(created.token);

    const stored = (await db.collection(FIREBASE_COLLECTIONS.API_TOKENS).doc(created.id).get()).data();
    expect(JSON.stringify(stored)).not.toContain(created.token);
    expect(stored?.lastUsedAt).not.toBeNull();
  });

  it('a read token cannot write (403) and cannot manage tokens (403); a write token can write but not manage tokens', async () => {
    const read = await tokens.create(a.uid, { name: 'r', scope: 'read', expiresInDays: null });
    const write403 = await call('/v1/tokens', read.token, { method: 'POST', body: '{}' });
    expect(write403.status).toBe(403);
    // The scope check itself answers (before the «managed in the app» check).
    expect((await write403.json()).message).toMatch(/read-only/);
    expect((await call('/v1/tokens/x', read.token, { method: 'PATCH', body: '{}' })).status).toBe(403);
    expect((await call(`/v1/tokens/${read.id}`, read.token, { method: 'DELETE' })).status).toBe(403);
    expect((await call('/v1/tokens', read.token)).status).toBe(403);

    const write = await tokens.create(a.uid, { name: 'w', scope: 'write', expiresInDays: null });
    const res = await call('/v1/tokens', write.token, { method: 'POST', body: JSON.stringify({ name: 'x', scope: 'write', expiresInDays: null }) });
    expect(res.status).toBe(403);
    expect((await res.json()).message).toMatch(/Settings/);
  });

  it('a revoked token → 401; revoking someone else\'s token → 404 and it keeps working', async () => {
    const t = await tokens.create(a.uid, { name: 'gone', scope: 'write', expiresInDays: null });
    const b = await signUp();
    expect((await call(`/v1/tokens/${t.id}`, b.idToken, { method: 'DELETE' })).status).toBe(404);
    expect((await call('/v1/me', t.token)).status).toBe(200);

    expect((await call(`/v1/tokens/${t.id}`, a.idToken, { method: 'DELETE' })).status).toBe(204);
    const res = await call('/v1/me', t.token);
    expect(res.status).toBe(401);
    expect((await res.json()).message).toMatch(/revoked/);
    const list = await (await call('/v1/tokens', a.idToken)).json();
    expect(list.tokens.map((x: { id: string }) => x.id)).not.toContain(t.id);
  });

  it('an expired token → 401 and drops out of the list', async () => {
    const t = await tokens.create(a.uid, { name: 'old', scope: 'read', expiresInDays: 1 });
    await db.collection(FIREBASE_COLLECTIONS.API_TOKENS).doc(t.id).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    const res = await call('/v1/me', t.token);
    expect(res.status).toBe(401);
    expect((await res.json()).message).toMatch(/expired/);
    expect((await tokens.list(a.uid)).map((x) => x.id)).not.toContain(t.id);
  });

  it('bad create bodies → 400', async () => {
    for (const body of [{}, { name: '', scope: 'read', expiresInDays: null }, { name: 'x', scope: 'admin', expiresInDays: null }, { name: 'x', scope: 'read', expiresInDays: 0 }, { name: 'x', scope: 'read', expiresInDays: 2.5 }]) {
      expect((await call('/v1/tokens', a.idToken, { method: 'POST', body: JSON.stringify(body) })).status).toBe(400);
    }
  });

  it('the rate limit answers 429 with Retry-After', async () => {
    const limited = createApp({ db, version: 't', commit: 't', verifyIdToken, rateLimit: 2 });
    const t = await tokens.create(a.uid, { name: 'rl', scope: 'read', expiresInDays: null });
    const hit = () => limited.request('/v1/me', { headers: { Authorization: `Bearer ${t.token}` } });
    expect((await hit()).status).toBe(200);
    expect((await hit()).status).toBe(200);
    const third = await hit();
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  it('unknown tokens from one address are limited before any lookup', async () => {
    const limited = createApp({ db, version: 't', commit: 't', verifyIdToken, ipRateLimit: 3 });
    const hit = (ip: string) => limited.request('/v1/me', { headers: { Authorization: 'Bearer tnx_guess', 'X-Real-IP': ip } });
    for (let i = 0; i < 3; i++) expect((await hit('10.0.0.1')).status).toBe(401);
    expect((await hit('10.0.0.1')).status).toBe(429);
    expect((await hit('10.0.0.2')).status).toBe(401);
  });

  it('CORS preflight is answered for the app', async () => {
    const res = await app.request('/v1/tokens', { method: 'OPTIONS', headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
