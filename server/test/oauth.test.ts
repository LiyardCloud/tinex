import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { s256 } from '../src/oauth/pkce';
import { OAuthStore } from '../src/oauth/store';
import { hashToken } from '../src/tokens';
import { client, closeDb, db, makeApp, newUid, stored } from './v1-helpers';

/**
 * TNX-115: the OAuth flow of the MCP specification (2026-07-28) end to end on the Firestore emulator — discovery,
 * client registration (metadata document and RFC 7591), consent, code + PKCE, refresh rotation, revoke, Disconnect.
 */
const API = 'https://api.example';
const APP = 'https://app.example';
const RESOURCE = `${API}/mcp`;
const CLIENT_ID = 'https://claude.example/oauth/client.json';
const REDIRECT = 'https://claude.example/api/mcp/auth_callback';

let metadataDoc: Record<string, unknown> = { client_id: CLIENT_ID, client_name: 'Claude', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' };
const fetched: string[] = [];
const clientFetch = (async (url: string | URL) => {
  fetched.push(String(url));
  return new Response(JSON.stringify(metadataDoc), { status: 200, headers: { 'Content-Type': 'application/json' } });
}) as typeof fetch;

let oversized = false;
const bigFetch = clientFetch;
const fetchDoc = (async (url: string | URL, init?: RequestInit) =>
  oversized ? new Response('x'.repeat(20_000), { status: 200 }) : bigFetch(url, init)) as typeof fetch;
/** DNS for the metadata hosts: `*.internal-net.example` points at a private network. */
const clientResolve = async (host: string) => (host.endsWith('internal-net.example') ? ['10.1.2.3'] : ['93.184.216.34']);

const app = makeApp({ publicUrl: API, appUrl: APP, clientFetch: fetchDoc, clientResolve });
afterAll(closeDb);

const VERIFIER = 'v'.repeat(20) + '-._~' + 'x'.repeat(30);
const CHALLENGE = s256(VERIFIER);

const authorizeUrl = (over: Record<string, string | undefined> = {}) => {
  const q = new URLSearchParams();
  const params: Record<string, string | undefined> = {
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    scope: 'read write',
    state: 'st-1',
    resource: RESOURCE,
    ...over,
  };
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, v);
  return `/oauth/authorize?${q}`;
};

const form = (path: string, fields: Record<string, string>) =>
  app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });

/** An MCP `initialize` on /mcp with this token: 200 when the token is good. */
const mcp = (token?: string) =>
  app.request('/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }),
  });

/** /oauth/authorize → the app's /connect?request=… → the request id. */
async function startAuthorize(over: Record<string, string | undefined> = {}): Promise<string> {
  const res = await app.request(authorizeUrl(over));
  expect(res.status).toBe(302);
  const to = new URL(res.headers.get('location')!);
  expect(`${to.origin}${to.pathname}`).toBe(`${APP}/connect`);
  return to.searchParams.get('request')!;
}

/** Consent as `uid`; returns the redirect back to the client. */
async function consent(uid: string, requestId: string, allow = true, scope?: 'read' | 'write'): Promise<URL> {
  const res = await client(app, uid)('POST', `/v1/connect/requests/${encodeURIComponent(requestId)}`, { allow, ...(scope ? { scope } : {}) });
  expect(res.status).toBe(200);
  return new URL(res.body.redirectTo);
}

async function exchange(code: string, over: Record<string, string> = {}) {
  const res = await form('/oauth/token', { grant_type: 'authorization_code', code, client_id: CLIENT_ID, redirect_uri: REDIRECT, code_verifier: VERIFIER, resource: RESOURCE, ...over });
  return { status: res.status, body: await res.json(), headers: res.headers };
}

async function connect(uid: string, scope?: 'read' | 'write') {
  const back = await consent(uid, await startAuthorize(), true, scope);
  const t = await exchange(back.searchParams.get('code')!);
  expect(t.status).toBe(200);
  return t.body as { access_token: string; refresh_token: string; scope: string; expires_in: number; token_type: string };
}

describe('discovery (criterion 3: metadata as the MCP spec asks)', () => {
  it('a call without a token points to the resource metadata, which points to the authorization server', async () => {
    const res = await mcp();
    expect(res.status).toBe(401);
    const header = res.headers.get('www-authenticate')!;
    expect(header).toMatch(/^Bearer /);
    const prmUrl = /resource_metadata="([^"]+)"/.exec(header)![1];
    expect(prmUrl).toBe(`${API}/.well-known/oauth-protected-resource/mcp`);

    const prm = await (await app.request(prmUrl.replace(API, ''))).json();
    expect(prm).toMatchObject({ resource: RESOURCE, authorization_servers: [API], scopes_supported: ['read', 'write'], bearer_methods_supported: ['header'] });
    expect(await (await app.request('/.well-known/oauth-protected-resource')).json()).toEqual(prm);

    const as = await (await app.request('/.well-known/oauth-authorization-server')).json();
    expect(as).toMatchObject({
      issuer: API,
      authorization_endpoint: `${API}/oauth/authorize`,
      token_endpoint: `${API}/oauth/token`,
      registration_endpoint: `${API}/oauth/register`,
      revocation_endpoint: `${API}/oauth/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });

  it('a browser client can read the challenge and the metadata (CORS)', async () => {
    const pre = await app.request('/mcp', { method: 'OPTIONS', headers: { Origin: 'https://claude.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization' } });
    expect(pre.headers.get('access-control-allow-origin')).toBe('*');
    const res = await app.request('/mcp', { method: 'POST', headers: { Origin: 'https://claude.example' } });
    expect(res.headers.get('access-control-expose-headers')).toMatch(/WWW-Authenticate/i);
    const meta = await app.request('/.well-known/oauth-authorization-server', { headers: { Origin: 'https://claude.example' } });
    expect(meta.headers.get('access-control-allow-origin')).toBe('*');
  });
});

describe('the full flow (criterion 1)', () => {
  it('metadata-document client: authorize → consent → code + PKCE → token → MCP → refresh with rotation', async () => {
    const uid = newUid('oauth');
    const requestId = await startAuthorize();
    expect(fetched).toContain(CLIENT_ID);
    expect(await stored(C.OAUTH_REQUESTS, requestId)).toBeUndefined(); // stored by hash only
    expect(await stored(C.OAUTH_REQUESTS, hashToken(requestId))).toMatchObject({ clientId: CLIENT_ID, scope: 'write', resource: RESOURCE });

    const view = await client(app, uid)('GET', `/v1/connect/requests/${encodeURIComponent(requestId)}`);
    expect(view.body).toEqual({ id: requestId, clientName: 'Claude', redirectHost: 'claude.example', clientHost: 'claude.example', scope: 'write', alreadyConnected: false });

    const back = await consent(uid, requestId);
    expect(`${back.origin}${back.pathname}`).toBe(REDIRECT);
    expect(back.searchParams.get('state')).toBe('st-1');
    expect(back.searchParams.get('iss')).toBe(API);
    const code = back.searchParams.get('code')!;
    expect(await stored(C.OAUTH_CODES, code)).toBeUndefined();

    const t = await exchange(code);
    expect(t.status).toBe(200);
    expect(t.headers.get('cache-control')).toBe('no-store');
    expect(t.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'read write' });
    expect(t.body.access_token).toMatch(/^tnxo_/);
    expect(t.body.refresh_token).toMatch(/^tnxr_[A-Za-z0-9]{20}\./);
    expect(await stored(C.OAUTH_TOKENS, hashToken(t.body.access_token))).toMatchObject({ kind: 'access', userId: uid, resource: RESOURCE, scope: 'write' });

    // The token opens /mcp, not /v1: it was issued for the MCP server only.
    expect((await mcp(t.body.access_token)).status).toBe(200);
    const v1 = await app.request('/v1/accounts', { headers: { Authorization: `Bearer ${t.body.access_token}` } });
    expect(v1.status).toBe(401);

    // The code works once.
    expect((await exchange(code)).body.error).toBe('invalid_grant');

    // Refresh: a new pair; the old access and refresh tokens stop working.
    const r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: t.body.refresh_token, client_id: CLIENT_ID });
    const fresh = await r.json();
    expect(r.status).toBe(200);
    expect(fresh.access_token).not.toBe(t.body.access_token);
    expect((await mcp(t.body.access_token)).status).toBe(401);
    expect((await mcp(fresh.access_token)).status).toBe(200);

    // Someone replays the old refresh token: refused, and the whole connection is revoked.
    const replay = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: t.body.refresh_token, client_id: CLIENT_ID });
    expect(replay.status).toBe(400);
    expect((await replay.json()).error).toBe('invalid_grant');
    expect((await mcp(fresh.access_token)).status).toBe(401);
    expect((await client(app, uid)('GET', '/v1/connected-apps')).body.apps).toEqual([]);
  });

  it('registered client (RFC 7591) goes through the same flow', async () => {
    const reg = await app.request('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Old client', redirect_uris: ['http://127.0.0.1:33418/callback'], token_endpoint_auth_method: 'none' }),
    });
    expect(reg.status).toBe(201);
    const registered = await reg.json();
    expect(registered).toMatchObject({ client_name: 'Old client', token_endpoint_auth_method: 'none', response_types: ['code'] });
    expect(registered.client_id).toMatch(/^tnxc_/);

    const uid = newUid('oauth-dcr');
    // One redirect address: redirect_uri may be left out.
    const id = await startAuthorize({ client_id: registered.client_id, redirect_uri: undefined, resource: undefined });
    const view = await client(app, uid)('GET', `/v1/connect/requests/${encodeURIComponent(id)}`);
    expect(view.body).toMatchObject({ clientName: 'Old client', clientHost: null, redirectHost: '127.0.0.1:33418' });
    const back = await consent(uid, id);
    const t = await exchange(back.searchParams.get('code')!, { client_id: registered.client_id, redirect_uri: 'http://127.0.0.1:33418/callback' });
    expect(t.status).toBe(200);
    expect((await mcp(t.body.access_token)).status).toBe(200);
    const apps = (await client(app, uid)('GET', '/v1/connected-apps')).body.apps;
    expect(apps).toEqual([expect.objectContaining({ name: 'Old client', host: '127.0.0.1:33418', scope: 'write', lastUsedAt: expect.any(String) })]);
  });

  it('registration refuses what this server cannot serve', async () => {
    const reg = (body: unknown) => app.request('/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect((await (await reg({ redirect_uris: ['http://evil.example/cb'] })).json()).error).toBe('invalid_redirect_uri');
    expect((await (await reg({ redirect_uris: ['https://a.example/cb#x'] })).json()).error).toBe('invalid_redirect_uri');
    expect((await (await reg({ redirect_uris: ['https://a.example/cb'], token_endpoint_auth_method: 'client_secret_basic' })).json()).error).toBe('invalid_client_metadata');
    expect((await (await reg({ redirect_uris: ['https://a.example/cb'], grant_types: ['client_credentials'] })).json()).error).toBe('invalid_client_metadata');
  });

  it('declining sends access_denied back with the state', async () => {
    const back = await consent(newUid('oauth-deny'), await startAuthorize(), false);
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('state')).toBe('st-1');
    expect(back.searchParams.get('code')).toBeNull();
  });

  it('the person can lower write to read; the client cannot raise it back on refresh', async () => {
    const uid = newUid('oauth-read');
    const t = await connect(uid, 'read');
    expect(t.scope).toBe('read');
    const r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: CLIENT_ID, scope: 'read write' });
    expect((await r.json()).error).toBe('invalid_scope');
  });

  it('a request is answered once, and only by a signed-in app caller', async () => {
    const uid = newUid('oauth-once');
    const id = await startAuthorize();
    await consent(uid, id);
    const again = await client(app, uid)('POST', `/v1/connect/requests/${encodeURIComponent(id)}`, { allow: true });
    expect(again.status).toBe(404);
    expect((await client(app, uid)('GET', `/v1/connect/requests/${encodeURIComponent(id)}`)).status).toBe(404);
    const anon = await app.request(`/v1/connect/requests/${encodeURIComponent(await startAuthorize())}`);
    expect(anon.status).toBe(401);
  });

  it('after connecting again, old refresh tokens and codes are merely stale: the new connection lives on', async () => {
    const uid = newUid('oauth-epoch');
    const first = await connect(uid);
    const staleCode = (await consent(uid, await startAuthorize())).searchParams.get('code')!;
    const second = await connect(uid);
    // Another copy of the client still holds the first refresh token: refused, but not taken as a replay.
    const old = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: first.refresh_token, client_id: CLIENT_ID });
    expect((await old.json()).error).toBe('invalid_grant');
    expect((await exchange(staleCode)).body.error).toBe('invalid_grant');
    expect((await mcp(second.access_token)).status).toBe(200);
    expect((await client(app, uid)('GET', '/v1/connected-apps')).body.apps).toHaveLength(1);
  });

  it('connecting again replaces the old tokens and says so on the consent screen', async () => {
    const uid = newUid('oauth-again');
    const first = await connect(uid);
    const id = await startAuthorize();
    expect((await client(app, uid)('GET', `/v1/connect/requests/${encodeURIComponent(id)}`)).body.alreadyConnected).toBe(true);
    const back = await consent(uid, id);
    expect((await mcp(first.access_token)).status).toBe(401);
    expect((await exchange(back.searchParams.get('code')!)).status).toBe(200);
    expect((await client(app, uid)('GET', '/v1/connected-apps')).body.apps).toHaveLength(1);
  });
});

describe('authorize and token errors', () => {
  it('errors before the client is trusted show a page; later ones go back to the client', async () => {
    const page = async (over: Record<string, string | undefined>) => {
      const res = await app.request(authorizeUrl(over));
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toMatch(/text\/html/);
      return res.text();
    };
    expect(await page({ client_id: 'tnxc_nope' })).toContain('Unknown client_id');
    expect(await page({ client_id: 'https://127.0.0.1/client.json' })).toContain('public host');
    expect(await page({ redirect_uri: 'https://evil.example/cb' })).toContain('not registered');
    expect(await page({ client_id: 'https://localhost./client.json' })).toContain('public host');
    expect(await page({ client_id: 'https://docs.internal-net.example/client.json' })).toContain('public host');
    expect(await page({ client_id: 'a/b' })).toContain('Unknown client_id');
    oversized = true;
    expect(await page({ client_id: 'https://big.example/client.json' })).toContain('too large');
    oversized = false;

    metadataDoc = { ...metadataDoc, client_id: 'https://other.example/client.json' };
    expect(await page({ client_id: 'https://claude.example/oauth/mismatch.json' })).toContain('does not match');
    metadataDoc = { client_id: CLIENT_ID, client_name: 'Claude', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' };

    const back = async (over: Record<string, string | undefined>) => {
      const res = await app.request(authorizeUrl(over));
      expect(res.status).toBe(302);
      const u = new URL(res.headers.get('location')!);
      expect(`${u.origin}${u.pathname}`).toBe(REDIRECT);
      expect(u.searchParams.get('state')).toBe('st-1');
      return u.searchParams.get('error');
    };
    expect(await back({ code_challenge: undefined })).toBe('invalid_request');
    expect(await back({ code_challenge_method: 'plain' })).toBe('invalid_request');
    expect(await back({ response_type: 'token' })).toBe('unsupported_response_type');
    expect(await back({ scope: 'admin' })).toBe('invalid_scope');
    expect(await back({ resource: 'https://elsewhere.example/mcp' })).toBe('invalid_target');
  });

  it('a wrong verifier, client or redirect burns the code', async () => {
    const uid = newUid('oauth-bad');
    const wrong: Record<string, string>[] = [{ code_verifier: 'w'.repeat(50) }, { client_id: 'https://other.example/c.json' }, { redirect_uri: 'https://claude.example/other' }];
    for (const over of wrong) {
      const back = await consent(uid, await startAuthorize());
      const code = back.searchParams.get('code')!;
      expect((await exchange(code, over)).body.error).toBe('invalid_grant');
      expect((await exchange(code)).body.error).toBe('invalid_grant');
    }
    expect((await form('/oauth/token', { grant_type: 'password', client_id: CLIENT_ID })).status).toBe(400);
    expect((await form('/oauth/token', { grant_type: 'authorization_code', code: 'x' })).status).toBe(401);
  });

  it('codes expire after 5 minutes', async () => {
    const uid = newUid('oauth-late');
    const code = (await consent(uid, await startAuthorize())).searchParams.get('code')!;
    const store = new OAuthStore(db);
    await expect(store.exchangeCode({ code, clientId: CLIENT_ID, redirectUri: REDIRECT, verifier: VERIFIER, resource: RESOURCE }, new Date(Date.now() + 6 * 60_000))).rejects.toMatchObject({ error: 'invalid_grant' });
  });
});

describe('revoke and Disconnect (criterion 2)', () => {
  it('Disconnect in Settings deletes the connection and every token; others cannot touch it', async () => {
    const uid = newUid('oauth-disc');
    const t = await connect(uid);
    const api = client(app, uid);
    const [entry] = (await api('GET', '/v1/connected-apps')).body.apps;
    expect(entry).toMatchObject({ name: 'Claude', host: 'claude.example', scope: 'write' });

    expect((await client(app, newUid('stranger'))('DELETE', `/v1/connected-apps/${entry.id}`)).status).toBe(404);
    expect((await mcp(t.access_token)).status).toBe(200);

    expect((await api('DELETE', `/v1/connected-apps/${entry.id}`)).status).toBe(204);
    expect((await mcp(t.access_token)).status).toBe(401);
    const r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: CLIENT_ID });
    expect((await r.json()).error).toBe('invalid_grant');
    expect((await db.collection(C.OAUTH_TOKENS).where('grantId', '==', entry.id).get()).size).toBe(0);
    expect((await api('GET', '/v1/connected-apps')).body.apps).toEqual([]);
  });

  it('connected apps are for the signed-in app only, not API or OAuth tokens', async () => {
    const t = await connect(newUid('oauth-scope'));
    const res = await app.request('/v1/connected-apps', { headers: { Authorization: `Bearer ${t.access_token}` } });
    expect(res.status).toBe(401);
  });

  it('/oauth/revoke: an access token ends itself, a refresh token the whole connection', async () => {
    const uid = newUid('oauth-revoke');
    const t = await connect(uid);
    expect((await form('/oauth/revoke', { token: t.access_token, client_id: CLIENT_ID })).status).toBe(200);
    expect((await mcp(t.access_token)).status).toBe(401);
    expect((await client(app, uid)('GET', '/v1/connected-apps')).body.apps).toHaveLength(1);

    expect((await form('/oauth/revoke', { token: t.refresh_token, client_id: CLIENT_ID })).status).toBe(200);
    expect((await client(app, uid)('GET', '/v1/connected-apps')).body.apps).toEqual([]);
    // Unknown tokens get the same answer.
    expect((await form('/oauth/revoke', { token: 'tnxo_nothing' })).status).toBe(200);
  });
});
