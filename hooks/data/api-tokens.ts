'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import type { ApiToken, CreateApiTokenInput, CreatedApiToken } from '@/core/models';
import { withInvalidation } from './invalidation';
import { useUid } from './queries';
import { apiFetch } from './tinex-api';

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
