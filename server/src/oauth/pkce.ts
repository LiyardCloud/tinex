import { createHash } from 'node:crypto';

/** PKCE (RFC 7636), S256 only: OAuth 2.1 forbids `plain` where S256 is possible, and every MCP client can do S256. */
export const s256 = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');

/** code_verifier: 43–128 unreserved characters. */
export const validVerifier = (v: string): boolean => /^[A-Za-z0-9\-._~]{43,128}$/.test(v);

/** code_challenge for S256: the base64url SHA-256 of a verifier, always 43 characters. */
export const validChallenge = (c: string): boolean => /^[A-Za-z0-9_-]{43}$/.test(c);
