import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { log } from '../log';

/**
 * OAuth clients, as the MCP specification (2026-07-28) registers them:
 * - Client ID Metadata Documents (the preferred way): the client id is an https URL of a JSON document with the
 *   client's name and redirect addresses; fetched on first use and cached for an hour.
 * - Dynamic Client Registration (RFC 7591, deprecated in MCP but still used by older clients): POST /oauth/register
 *   stores the client in `oauthClients`.
 * Only public clients (no secret, `token_endpoint_auth_method: none`): PKCE protects the code exchange.
 */
export interface OAuthClient {
  clientId: string;
  name: string;
  redirectUris: string[];
  kind: 'metadata' | 'registered';
  /** The host of a metadata document URL; null for a registered client (its id says nothing about who it is). */
  host: string | null;
}

export const METADATA_TIMEOUT_MS = 5000;
export const METADATA_MAX_BYTES = 10 * 1024;
const CACHE_MS = 60 * 60 * 1000;
const NAME_MAX = 100;

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Is `asked` one of the client's redirect addresses? Exact match, except that an http loopback address matches on
 * any port: native apps pick a free port on each run (OAuth 2.1 §8.4.2).
 */
export function redirectAllowed(registered: string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  let a: URL;
  try {
    a = new URL(asked);
  } catch {
    return false;
  }
  if (a.protocol !== 'http:' || !LOOPBACK.includes(a.hostname) || a.hash) return false;
  return registered.some((r) => {
    const u = new URL(r);
    return u.protocol === 'http:' && u.hostname === a.hostname && u.pathname === a.pathname && u.search === a.search;
  });
}

/** https anywhere, or http on this machine only (native apps' loopback redirect, OAuth 2.1 §8.4.2). No fragments. */
export function validRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && LOOPBACK.includes(u.hostname);
}

/** Addresses a metadata fetch must never reach: this machine, private networks, link-local, CGNAT (SSRF guard). */
export function privateAddress(ip: string): boolean {
  const v = ip.toLowerCase();
  if (isIP(v) === 6) {
    if (v === '::' || v === '::1') return true;
    const mapped = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return privateAddress(mapped[1]);
    // unique local, link-local; NAT64 (64:ff9b::/96), 6to4 (2002::/16) and IPv4-compatible forms embed an IPv4
    // address that this check can't see in hex: refuse them all, no client publishes its document there.
    return /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('64:ff9b:') || v.startsWith('2002:') || v.startsWith('::ffff:') || /^::[0-9a-f]/.test(v);
  }
  const ip4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (!ip4) return true; // not an address we understand: refuse
  const [a, b] = [Number(ip4[1]), Number(ip4[2])];
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Names that are local by definition; a trailing dot (`localhost.`) changes nothing. */
function blockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.startsWith('[')) return true; // IPv6 literals: no legitimate client publishes its document there
  return isIP(h) === 4 && privateAddress(h);
}

/** Every address a name resolves to (the fetch may pick any of them). */
export type ResolveHost = (hostname: string) => Promise<string[]>;
const resolveHost: ResolveHost = async (hostname) => (await lookup(hostname, { all: true, verbatim: true })).map((a) => a.address);

/** Reads at most `max` bytes of a body; null when it is longer. */
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Ids this server gives out at registration (`tnxc_` + 16 random bytes). */
const REGISTERED_ID = /^tnxc_[A-Za-z0-9_-]{22}$/;

/** A client id that is a metadata document URL: https, with a path, no fragment or credentials, not a private host. */
export function metadataUrl(clientId: string): URL | null {
  let u: URL;
  try {
    u = new URL(clientId);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.pathname === '/' || u.hash || u.username || u.password || blockedHost(u.hostname)) return null;
  return u;
}

const cleanName = (v: unknown, fallback: string): string => (typeof v === 'string' && v.trim() ? v.trim().slice(0, NAME_MAX) : fallback);

export type ClientLookup = { ok: true; client: OAuthClient } | { ok: false; reason: string };

/** Finds a client by id: fetches its metadata document or reads its registration. */
export class ClientRegistry {
  private readonly cache = new Map<string, { client: OAuthClient; until: number }>();

  constructor(
    private readonly db: Firestore,
    private readonly fetcher: typeof fetch = fetch,
    private readonly resolve: ResolveHost = resolveHost,
  ) {}

  async lookup(clientId: string): Promise<ClientLookup> {
    if (!clientId || clientId.length > 2000) return { ok: false, reason: 'client_id is missing' };
    if (/^https?:/i.test(clientId)) return this.fromMetadata(clientId);
    if (!REGISTERED_ID.test(clientId)) return { ok: false, reason: 'Unknown client_id' };
    const snap = await this.db.collection(C.OAUTH_CLIENTS).doc(clientId).get();
    const d = snap.data();
    if (!d) return { ok: false, reason: 'Unknown client_id' };
    return { ok: true, client: { clientId, name: d.name, redirectUris: d.redirectUris, kind: 'registered', host: null } };
  }

  private async fromMetadata(clientId: string): Promise<ClientLookup> {
    const cached = this.cache.get(clientId);
    if (cached && cached.until > Date.now()) return { ok: true, client: cached.client };
    const url = metadataUrl(clientId);
    if (!url) return { ok: false, reason: 'client_id must be an https URL with a path on a public host' };
    let doc: Record<string, unknown>;
    try {
      // The name must not lead to this machine or a private network either (checked before the fetch).
      const addresses = await this.resolve(url.hostname.replace(/\.$/, ''));
      if (addresses.length === 0 || addresses.some(privateAddress)) return { ok: false, reason: 'client_id must be an https URL with a path on a public host' };
      const res = await this.fetcher(url, { redirect: 'manual', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(METADATA_TIMEOUT_MS) });
      if (res.status !== 200) return { ok: false, reason: `Client metadata document answered ${res.status}` };
      const text = Number(res.headers.get('content-length') ?? 0) > METADATA_MAX_BYTES ? null : await readCapped(res, METADATA_MAX_BYTES);
      if (text === null) return { ok: false, reason: 'Client metadata document is too large' };
      doc = JSON.parse(text);
    } catch (err) {
      log('warn', 'client metadata fetch failed', { host: url.host, error: (err as Error).message });
      return { ok: false, reason: 'Could not read the client metadata document' };
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, reason: 'Client metadata document is not a JSON object' };
    if (doc.client_id !== clientId) return { ok: false, reason: 'client_id in the metadata document does not match its URL' };
    const uris = doc.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 20 || !uris.every(validRedirectUri)) {
      return { ok: false, reason: 'redirect_uris in the metadata document are missing or invalid' };
    }
    const method = doc.token_endpoint_auth_method;
    if (method !== undefined && method !== 'none') return { ok: false, reason: 'Only public clients (token_endpoint_auth_method none) are supported' };
    const client: OAuthClient = { clientId, name: cleanName(doc.client_name, url.host), redirectUris: uris as string[], kind: 'metadata', host: url.host };
    this.cache.set(clientId, { client, until: Date.now() + CACHE_MS });
    if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value as string);
    return { ok: true, client };
  }

  /** RFC 7591 registration of a public client. Returns the registration answer, or an error description. */
  async register(body: unknown, now = new Date()): Promise<{ ok: true; answer: Record<string, unknown> } | { ok: false; error: string; description: string }> {
    const fail = (error: string, description: string) => ({ ok: false as const, error, description });
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('invalid_client_metadata', 'Send the client metadata as a JSON object');
    const b = body as Record<string, unknown>;
    const uris = b.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 20) return fail('invalid_redirect_uri', 'redirect_uris: 1–20 addresses');
    if (!uris.every(validRedirectUri)) return fail('invalid_redirect_uri', 'redirect_uris: https, or http on localhost, without a fragment');
    const method = b.token_endpoint_auth_method ?? 'none';
    if (method !== 'none') return fail('invalid_client_metadata', 'Only public clients: token_endpoint_auth_method none');
    const grants = (b.grant_types as unknown[] | undefined) ?? ['authorization_code', 'refresh_token'];
    if (!Array.isArray(grants) || !grants.every((g) => g === 'authorization_code' || g === 'refresh_token')) {
      return fail('invalid_client_metadata', 'grant_types: authorization_code, refresh_token');
    }
    const responses = (b.response_types as unknown[] | undefined) ?? ['code'];
    if (!Array.isArray(responses) || !responses.every((r) => r === 'code')) return fail('invalid_client_metadata', 'response_types: code');
    const clientId = `tnxc_${randomBytes(16).toString('base64url')}`;
    const name = cleanName(b.client_name, new URL(uris[0] as string).host);
    await this.db.collection(C.OAUTH_CLIENTS).doc(clientId).create({ name, redirectUris: uris, createdAt: Timestamp.fromDate(now) });
    return {
      ok: true,
      answer: {
        client_id: clientId,
        client_id_issued_at: Math.floor(now.getTime() / 1000),
        client_name: name,
        redirect_uris: uris,
        grant_types: grants,
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
    };
  }
}
