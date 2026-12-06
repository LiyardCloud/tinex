import { randomBytes } from 'node:crypto';
import { Timestamp, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { ApiTokenScope, ConnectedApp } from '@/core/models';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { hashToken } from '../tokens';
import type { OAuthClient } from './clients';
import { s256 } from './pkce';

/**
 * OAuth state in Firestore (server-only collections, see constants.ts). Every secret — code, access token, refresh
 * token — is stored only as its SHA-256 hash, the document id, so a lookup is one read and a leaked database holds
 * nothing usable.
 *
 * - A grant is one connected app: one per person and client. Consenting again replaces its access and its tokens.
 * - Access token `tnxo_…`: one hour. Refresh token `tnxr_<grant id>.<epoch>.<random>`: 30 days, rotated on every
 *   use. The old one is deleted, so a refresh token of the grant's current epoch that is presented again was stolen
 *   or replayed: the whole grant is revoked (OAuth 2.1 §4.3.1). Consenting again starts a new epoch, so tokens and
 *   codes from before it just stop working instead of looking like a replay.
 * - Disconnect deletes the grant and all its tokens.
 */
export const ACCESS_PREFIX = 'tnxo_';
export const REFRESH_PREFIX = 'tnxr_';
export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_S = 30 * 24 * 60 * 60;
export const CODE_TTL_S = 5 * 60;
export const REQUEST_TTL_S = 10 * 60;
/** `lastUsedAt` of a grant is written at most this often (one write instead of one per request). */
const TOUCH_EVERY_MS = 5 * 60 * 1000;

export const looksLikeOAuthAccessToken = (t: string): boolean => t.startsWith(ACCESS_PREFIX);

const secret = () => randomBytes(32).toString('base64url');
const newEpoch = () => randomBytes(6).toString('base64url').replace(/[-_]/g, 'x');
const later = (now: Date, seconds: number) => Timestamp.fromMillis(now.getTime() + seconds * 1000);
const expired = (t: Timestamp, now: Date) => t.toMillis() <= now.getTime();
/** `read write` → write; `read` → read (write includes read, as with API tokens). */
export const scopeOf = (scope: string): ApiTokenScope => (scope.split(' ').includes('write') ? 'write' : 'read');
export const scopeString = (s: ApiTokenScope): string => (s === 'write' ? 'read write' : 'read');

export interface RequestDoc {
  clientId: string;
  clientName: string;
  clientHost: string | null;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scope: ApiTokenScope;
  resource: string;
  createdAt: Timestamp;
  expiresAt: Timestamp;
}

interface CodeDoc {
  grantId: string;
  epoch: string;
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: ApiTokenScope;
  resource: string;
  expiresAt: Timestamp;
}

export interface GrantDoc {
  /** Changes on every consent: older codes and refresh tokens no longer belong to this connection. */
  epoch: string;
  userId: string;
  clientId: string;
  clientName: string;
  host: string;
  scope: ApiTokenScope;
  resource: string;
  createdAt: Timestamp;
  lastUsedAt: Timestamp | null;
}

interface TokenDoc {
  kind: 'access' | 'refresh';
  grantId: string;
  userId: string;
  clientId: string;
  scope: ApiTokenScope;
  resource: string;
  createdAt: Timestamp;
  expiresAt: Timestamp;
}

export interface IssuedTokens {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

/** An `invalid_grant` / `invalid_request` … answer of the token endpoint (RFC 6749 §5.2). */
export class OAuthError extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly status: 400 | 401 = 400,
  ) {
    super(description);
  }
}

export interface AccessCheck {
  userId: string;
  grantId: string;
  scope: ApiTokenScope;
  resource: string;
}

export class OAuthStore {
  private readonly touched = new Map<string, number>();

  constructor(private readonly db: Firestore) {}

  private col(name: string) {
    return this.db.collection(name);
  }

  /* ---------- authorization requests (waiting for consent) ---------- */

  async createRequest(client: OAuthClient, input: { redirectUri: string; state: string | null; codeChallenge: string; scope: ApiTokenScope; resource: string }, now = new Date()): Promise<string> {
    const id = secret();
    const doc: RequestDoc = {
      clientId: client.clientId,
      clientName: client.name,
      clientHost: client.host,
      ...input,
      createdAt: Timestamp.fromDate(now),
      expiresAt: later(now, REQUEST_TTL_S),
    };
    await this.col(C.OAUTH_REQUESTS).doc(hashToken(id)).create(doc);
    return id;
  }

  async getRequest(id: string, now = new Date()): Promise<RequestDoc | null> {
    const doc = (await this.col(C.OAUTH_REQUESTS).doc(hashToken(id)).get()).data() as RequestDoc | undefined;
    return doc && !expired(doc.expiresAt, now) ? doc : null;
  }

  async grantOf(userId: string, clientId: string): Promise<{ id: string; doc: GrantDoc } | null> {
    const snap = await this.col(C.OAUTH_GRANTS).where('userId', '==', userId).where('clientId', '==', clientId).limit(1).get();
    return snap.empty ? null : { id: snap.docs[0].id, doc: snap.docs[0].data() as GrantDoc };
  }

  /**
   * The person's answer. The request is used up either way. Allow: the grant is created or replaced (its old tokens
   * go) and a one-time code is issued. Returns the address to send the browser to.
   */
  async decide(requestId: string, userId: string, allow: boolean, scope: ApiTokenScope | undefined, issuer: string, now = new Date()): Promise<string | null> {
    const reqRef = this.col(C.OAUTH_REQUESTS).doc(hashToken(requestId));
    const code = secret();
    const result = await this.db.runTransaction(async (tx) => {
      const req = (await tx.get(reqRef)).data() as RequestDoc | undefined;
      if (!req || expired(req.expiresAt, now)) return null;
      const back = new URL(req.redirectUri);
      if (req.state !== null) back.searchParams.set('state', req.state);
      back.searchParams.set('iss', issuer);
      if (!allow) {
        tx.delete(reqRef);
        back.searchParams.set('error', 'access_denied');
        back.searchParams.set('error_description', 'The person declined access');
        return back.toString();
      }
      // The person can lower write to read, never raise it.
      const granted: ApiTokenScope = req.scope === 'write' && scope !== 'read' ? 'write' : 'read';
      const existing = await tx.get(this.col(C.OAUTH_GRANTS).where('userId', '==', userId).where('clientId', '==', req.clientId).limit(1));
      const grantRef = existing.empty ? this.col(C.OAUTH_GRANTS).doc() : existing.docs[0].ref;
      const oldTokens = existing.empty ? [] : (await tx.get(this.col(C.OAUTH_TOKENS).where('grantId', '==', grantRef.id))).docs;
      tx.delete(reqRef);
      for (const t of oldTokens) tx.delete(t.ref);
      const grant: GrantDoc = {
        epoch: newEpoch(),
        userId,
        clientId: req.clientId,
        clientName: req.clientName,
        host: req.clientHost ?? back.host,
        scope: granted,
        resource: req.resource,
        createdAt: Timestamp.fromDate(now),
        lastUsedAt: null,
      };
      tx.set(grantRef, grant);
      const codeDoc: CodeDoc = {
        grantId: grantRef.id,
        epoch: grant.epoch,
        userId,
        clientId: req.clientId,
        redirectUri: req.redirectUri,
        codeChallenge: req.codeChallenge,
        scope: granted,
        resource: req.resource,
        expiresAt: later(now, CODE_TTL_S),
      };
      tx.create(this.col(C.OAUTH_CODES).doc(hashToken(code)), codeDoc);
      back.searchParams.set('code', code);
      return back.toString();
    });
    return result;
  }

  /* ---------- token endpoint ---------- */

  private issue(tx: Transaction, grantId: string, g: { epoch: string; userId: string; clientId: string; scope: ApiTokenScope; resource: string }, now: Date): IssuedTokens {
    const access = ACCESS_PREFIX + secret();
    const refresh = `${REFRESH_PREFIX}${grantId}.${g.epoch}.${secret()}`;
    const base = { grantId, userId: g.userId, clientId: g.clientId, scope: g.scope, resource: g.resource, createdAt: Timestamp.fromDate(now) };
    tx.create(this.col(C.OAUTH_TOKENS).doc(hashToken(access)), { ...base, kind: 'access', expiresAt: later(now, ACCESS_TTL_S) } satisfies TokenDoc);
    tx.create(this.col(C.OAUTH_TOKENS).doc(hashToken(refresh)), { ...base, kind: 'refresh', expiresAt: later(now, REFRESH_TTL_S) } satisfies TokenDoc);
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: scopeString(g.scope) };
  }

  /** authorization_code grant: the code is used up on the first try, right or wrong. */
  async exchangeCode(input: { code: string; clientId: string; redirectUri: string | null; verifier: string; resource: string | null }, now = new Date()): Promise<IssuedTokens> {
    const codeRef = this.col(C.OAUTH_CODES).doc(hashToken(input.code));
    const result = await this.db.runTransaction(async (tx): Promise<IssuedTokens | OAuthError> => {
      const code = (await tx.get(codeRef)).data() as CodeDoc | undefined;
      if (!code) return new OAuthError('invalid_grant', 'Unknown or used authorization code');
      const grant = (await tx.get(this.col(C.OAUTH_GRANTS).doc(code.grantId))).data() as GrantDoc | undefined;
      // Burnt on the first try, right or wrong: errors are returned, not thrown, so the delete commits.
      tx.delete(codeRef);
      if (expired(code.expiresAt, now)) return new OAuthError('invalid_grant', 'Authorization code expired');
      if (code.clientId !== input.clientId) return new OAuthError('invalid_grant', 'The code was issued to another client');
      if (input.redirectUri !== null && input.redirectUri !== code.redirectUri) return new OAuthError('invalid_grant', 'redirect_uri does not match the authorization request');
      if (s256(input.verifier) !== code.codeChallenge) return new OAuthError('invalid_grant', 'code_verifier does not match the code_challenge');
      if (input.resource !== null && input.resource !== code.resource) return new OAuthError('invalid_target', 'resource does not match the authorization request');
      if (!grant || grant.epoch !== code.epoch) return new OAuthError('invalid_grant', 'The app was disconnected or connected again');
      return this.issue(tx, code.grantId, code, now);
    });
    if (result instanceof OAuthError) throw result;
    return result;
  }

  /** refresh_token grant with rotation; a replayed refresh token revokes the whole grant. */
  async refresh(input: { refreshToken: string; clientId: string; scope: string | null; resource: string | null }, now = new Date()): Promise<IssuedTokens> {
    const m = /^tnxr_([A-Za-z0-9]{20})\.([A-Za-z0-9]{8})\.[A-Za-z0-9_-]{43}$/.exec(input.refreshToken);
    if (!m) throw new OAuthError('invalid_grant', 'Unknown refresh token');
    const [, grantId, epoch] = m;
    const tokenRef = this.col(C.OAUTH_TOKENS).doc(hashToken(input.refreshToken));
    const grantRef = this.col(C.OAUTH_GRANTS).doc(grantId);
    let replayed = false;
    try {
      return await this.db.runTransaction(async (tx) => {
        replayed = false;
        const [tokenSnap, grantSnap] = await Promise.all([tx.get(tokenRef), tx.get(grantRef)]);
        const token = tokenSnap.data() as TokenDoc | undefined;
        const grant = grantSnap.data() as GrantDoc | undefined;
        if (!grant) throw new OAuthError('invalid_grant', 'The app was disconnected');
        if (!token) {
          // Of the current connection, but already rotated away: someone used it before. A token from before the
          // person connected again (older epoch) is merely stale.
          if (grant.epoch === epoch && grant.clientId === input.clientId) replayed = true;
          throw new OAuthError('invalid_grant', 'Refresh token was already used; the app has to connect again');
        }
        if (token.kind !== 'refresh' || token.grantId !== grantId) throw new OAuthError('invalid_grant', 'Unknown refresh token');
        if (token.clientId !== input.clientId) throw new OAuthError('invalid_grant', 'The token was issued to another client');
        if (expired(token.expiresAt, now)) throw new OAuthError('invalid_grant', 'Refresh token expired');
        if (input.resource !== null && input.resource !== token.resource) throw new OAuthError('invalid_target', 'resource does not match the grant');
        let scope = grant.scope;
        if (input.scope !== null) {
          const asked = scopeOf(input.scope);
          if (asked === 'write' && grant.scope !== 'write') throw new OAuthError('invalid_scope', 'The app was granted read access only');
          scope = asked;
        }
        const oldAccess = (await tx.get(this.col(C.OAUTH_TOKENS).where('grantId', '==', grantId).where('kind', '==', 'access'))).docs;
        tx.delete(tokenRef);
        for (const d of oldAccess) tx.delete(d.ref);
        tx.update(grantRef, { lastUsedAt: Timestamp.fromDate(now) });
        return this.issue(tx, grantId, { ...grant, scope }, now);
      });
    } finally {
      if (replayed) await this.revokeGrant(grantId);
    }
  }

  /* ---------- using and revoking ---------- */

  /** An access token presented to a resource. Expired ones are deleted on sight. */
  async checkAccess(token: string, now = new Date()): Promise<AccessCheck | null> {
    const ref = this.col(C.OAUTH_TOKENS).doc(hashToken(token));
    const doc = (await ref.get()).data() as TokenDoc | undefined;
    if (!doc || doc.kind !== 'access') return null;
    if (expired(doc.expiresAt, now)) {
      await ref.delete().catch(() => undefined);
      return null;
    }
    return { userId: doc.userId, grantId: doc.grantId, scope: doc.scope, resource: doc.resource };
  }

  /** Records use on the grant; throttled in memory. Never fails the request. */
  async touch(grantId: string, now = new Date()): Promise<void> {
    const last = this.touched.get(grantId) ?? 0;
    if (now.getTime() - last < TOUCH_EVERY_MS) return;
    this.touched.set(grantId, now.getTime());
    if (this.touched.size > 5000) this.touched.clear();
    await this.col(C.OAUTH_GRANTS).doc(grantId).update({ lastUsedAt: Timestamp.fromDate(now) }).catch(() => undefined);
  }

  /** RFC 7009: a refresh token ends the whole connection, an access token only itself. Unknown tokens are ignored. */
  async revokeToken(token: string, clientId: string | null): Promise<void> {
    const ref = this.col(C.OAUTH_TOKENS).doc(hashToken(token));
    const doc = (await ref.get()).data() as TokenDoc | undefined;
    if (!doc || (clientId !== null && doc.clientId !== clientId)) return;
    if (doc.kind === 'refresh') await this.revokeGrant(doc.grantId);
    else await ref.delete();
  }

  /**
   * Disconnect: the grant and every token of it. With `userId`, only that person's grant. The grant goes first: a
   * refresh reads it in its transaction, so none can add tokens after that, and the query below sees every token.
   */
  async revokeGrant(grantId: string, userId?: string): Promise<boolean> {
    const grantRef = this.col(C.OAUTH_GRANTS).doc(grantId);
    const grant = (await grantRef.get()).data() as GrantDoc | undefined;
    if (!grant || (userId !== undefined && grant.userId !== userId)) return false;
    await grantRef.delete();
    const refs: DocumentReference[] = (await this.col(C.OAUTH_TOKENS).where('grantId', '==', grantId).get()).docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = this.db.batch();
      for (const r of refs.slice(i, i + 400)) batch.delete(r);
      await batch.commit();
    }
    this.touched.delete(grantId);
    return true;
  }

  async listGrants(userId: string): Promise<ConnectedApp[]> {
    const snap = await this.col(C.OAUTH_GRANTS).where('userId', '==', userId).get();
    return snap.docs
      .map((d) => {
        const g = d.data() as GrantDoc;
        return { id: d.id, name: g.clientName, host: g.host, scope: g.scope, connectedAt: g.createdAt.toDate(), lastUsedAt: g.lastUsedAt?.toDate() ?? null };
      })
      .sort((a, b) => b.connectedAt.getTime() - a.connectedAt.getTime());
  }
}
