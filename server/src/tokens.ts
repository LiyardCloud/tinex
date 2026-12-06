import { createHash, randomBytes } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { ApiToken, ApiTokenScope, CreatedApiToken } from '@/core/models';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

/**
 * Personal API tokens. The token is `tnx_` + 32 random bytes (base64url) and is returned once; Firestore keeps only
 * its SHA-256 hash as the document id (`apiTokens/{hash}`), so a lookup is one document read and a leaked database
 * does not leak usable tokens. The collection is server-only: firestore.rules have no match for it.
 */
export const TOKEN_PREFIX = 'tnx_';
export const MAX_ACTIVE_TOKENS = 20;
/** `lastUsedAt` is written at most this often per token (one write instead of one per request). */
export const LAST_USED_EVERY_MS = 5 * 60 * 1000;

export interface TokenDoc {
  userId: string;
  name: string;
  scope: ApiTokenScope;
  prefix: string;
  createdAt: Timestamp;
  expiresAt: Timestamp | null;
  lastUsedAt: Timestamp | null;
  /** Set on revoke; the document stays so the list can be audited server-side. */
  revokedAt: Timestamp | null;
}

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
export const looksLikeApiToken = (token: string): boolean => token.startsWith(TOKEN_PREFIX);

const toDate = (t: Timestamp | null | undefined): Date | null => (t ? t.toDate() : null);

function toApiToken(id: string, d: TokenDoc): ApiToken {
  return {
    id,
    name: d.name,
    scope: d.scope,
    prefix: d.prefix,
    createdAt: d.createdAt.toDate(),
    expiresAt: toDate(d.expiresAt),
    lastUsedAt: toDate(d.lastUsedAt),
  };
}

export type TokenCheck =
  | { ok: true; id: string; doc: TokenDoc }
  | { ok: false; reason: 'unknown' | 'revoked' | 'expired' };

export class TokenStore {
  constructor(private readonly db: Firestore) {}

  private get col() {
    return this.db.collection(FIREBASE_COLLECTIONS.API_TOKENS);
  }

  /** Active tokens of one user (not revoked, not expired), newest first. */
  async list(userId: string, now = new Date()): Promise<ApiToken[]> {
    const snap = await this.col.where('userId', '==', userId).get();
    return snap.docs
      .map((d) => ({ id: d.id, doc: d.data() as TokenDoc }))
      .filter(({ doc }) => !doc.revokedAt && !(doc.expiresAt && doc.expiresAt.toMillis() <= now.getTime()))
      .map(({ id, doc }) => toApiToken(id, doc))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async create(userId: string, input: { name: string; scope: ApiTokenScope; expiresInDays: number | null }, now = new Date()): Promise<CreatedApiToken> {
    const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const id = hashToken(token);
    const doc: TokenDoc = {
      userId,
      name: input.name,
      scope: input.scope,
      prefix: token.slice(0, TOKEN_PREFIX.length + 4),
      createdAt: Timestamp.fromDate(now),
      expiresAt: input.expiresInDays === null ? null : Timestamp.fromMillis(now.getTime() + input.expiresInDays * 86_400_000),
      lastUsedAt: null,
      revokedAt: null,
    };
    await this.col.doc(id).create(doc);
    return { ...toApiToken(id, doc), token };
  }

  /** Revokes one of the user's tokens. False when there is no such token of this user (or it is already revoked). */
  async revoke(userId: string, id: string, now = new Date()): Promise<boolean> {
    const ref = this.col.doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const doc = snap.data() as TokenDoc | undefined;
      if (!doc || doc.userId !== userId || doc.revokedAt) return false;
      tx.update(ref, { revokedAt: Timestamp.fromDate(now) });
      return true;
    });
  }

  /** Looks a presented token up by its hash. */
  async check(token: string, now = new Date()): Promise<TokenCheck> {
    const id = hashToken(token);
    const snap = await this.col.doc(id).get();
    const doc = snap.data() as TokenDoc | undefined;
    if (!doc) return { ok: false, reason: 'unknown' };
    if (doc.revokedAt) return { ok: false, reason: 'revoked' };
    if (doc.expiresAt && doc.expiresAt.toMillis() <= now.getTime()) return { ok: false, reason: 'expired' };
    return { ok: true, id, doc };
  }

  /** Records use; skipped when the last record is recent. Never fails the request. */
  async touch(id: string, doc: TokenDoc, now = new Date()): Promise<void> {
    if (doc.lastUsedAt && now.getTime() - doc.lastUsedAt.toMillis() < LAST_USED_EVERY_MS) return;
    await this.col.doc(id).update({ lastUsedAt: Timestamp.fromDate(now) }).catch(() => undefined);
  }
}
