/**
 * Personal API token (TNX-113), as the Tinex server returns it: the token itself is shown once on creation and only
 * its SHA-256 hash is stored (`apiTokens/{hash}`, server-only collection).
 */
export type ApiTokenScope = 'read' | 'write';

export interface ApiToken {
  id: string;
  name: string;
  scope: ApiTokenScope;
  /** First characters of the token, to tell tokens apart in the list («tnx_ab12…»). */
  prefix: string;
  createdAt: Date;
  /** null: never expires. */
  expiresAt: Date | null;
  lastUsedAt: Date | null;
}

export interface CreateApiTokenInput {
  name: string;
  scope: ApiTokenScope;
  /** Days until it expires; null: never. */
  expiresInDays: number | null;
}

/** Answer to a create: the list entry plus the token, which is never returned again. */
export interface CreatedApiToken extends ApiToken {
  token: string;
}
