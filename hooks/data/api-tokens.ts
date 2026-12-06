'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import type { ApiToken, CreateApiTokenInput, CreatedApiToken } from '@/core/models';
import { auth } from '@/lib/firebase';
import { withInvalidation } from './invalidation';
import { useUid } from './queries';

/**
 * Personal API tokens live on the Tinex server (TNX-113): the browser never sees the `apiTokens` collection, it asks
 * the server with the signed-in user's Firebase ID token. Production: api.tinex.liyard.cloud; with the emulators the
 * local server (`npm run server:dev`, port 8790). NEXT_PUBLIC_TINEX_API_URL overrides both.
 */
export const API_URL =
  process.env.NEXT_PUBLIC_TINEX_API_URL ||
  (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true' ? 'http://127.0.0.1:8790' : 'https://api.tinex.liyard.cloud');

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new ApiError(401, 'Not signed in');
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.message === 'string' ? body.message : `Request failed (${res.status})`);
  return body as T;
}

type Wire<T> = Omit<T, 'createdAt' | 'expiresAt' | 'lastUsedAt'> & { createdAt: string; expiresAt: string | null; lastUsedAt: string | null };
const date = (s: string | null) => (s ? new Date(s) : null);
function fromWire<T extends ApiToken>(t: Wire<T>): T {
  return { ...t, createdAt: new Date(t.createdAt), expiresAt: date(t.expiresAt), lastUsedAt: date(t.lastUsedAt) } as T;
}

/** The signed-in user's active API tokens (not persisted: the list is small and only Settings reads it). */
export function useApiTokensQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.apiTokens(uid),
    queryFn: async () => (await apiFetch<{ tokens: Wire<ApiToken>[] }>('/v1/tokens')).tokens.map((t) => fromWire(t)),
    enabled: !!uid,
    retry: 1,
    meta: { persist: false },
  });
}

/** Creates a token; the answer holds the token itself, shown once. */
export function useCreateApiToken() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(
    withInvalidation(queryClient, uid || null, 'createApiToken', async (_uid, input: CreateApiTokenInput) =>
      fromWire(await apiFetch<Wire<CreatedApiToken>>('/v1/tokens', { method: 'POST', body: JSON.stringify(input) })),
    ),
  );
}

export function useRevokeApiToken() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(
    withInvalidation(queryClient, uid || null, 'revokeApiToken', (_uid, id: string) => apiFetch<void>(`/v1/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })),
  );
}
