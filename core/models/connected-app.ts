import type { ApiTokenScope } from './api-token';

/**
 * An app connected to Tinex through OAuth (TNX-115), e.g. the Claude connector: one per person and client. The
 * Tinex server keeps it (`oauthGrants`, server-only collection) together with the hashes of its tokens.
 */
export interface ConnectedApp {
  id: string;
  /** The client's own name, from its metadata document or registration. */
  name: string;
  /** Where the app lives: the host of its client id or of its redirect address. */
  host: string;
  scope: ApiTokenScope;
  connectedAt: Date;
  lastUsedAt: Date | null;
}

/** What the consent screen shows for a pending authorization request. */
export interface OAuthConsentRequest {
  id: string;
  clientName: string;
  /** Host the person is sent back to after the decision. */
  redirectHost: string;
  /** Host of the client id when it is a metadata document URL; null for a registered client. */
  clientHost: string | null;
  /** The access the app asks for; the person may lower write to read. */
  scope: ApiTokenScope;
  /** The person already connected this app: the new answer replaces the old access. */
  alreadyConnected: boolean;
}
