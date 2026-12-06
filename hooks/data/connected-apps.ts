'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import type { ApiTokenScope, ConnectedApp, OAuthConsentRequest } from '@/core/models';
import { withInvalidation } from './invalidation';
import { useUid } from './queries';
import { apiFetch } from './tinex-api';

/**
 * Apps connected through OAuth (TNX-115), e.g. the Claude connector. They live on the Tinex server; Disconnect
 * deletes the connection and every token of it there.
 */
type Wire = Omit<ConnectedApp, 'connectedAt' | 'lastUsedAt'> & { connectedAt: string; lastUsedAt: string | null };
const fromWire = (a: Wire): ConnectedApp => ({ ...a, connectedAt: new Date(a.connectedAt), lastUsedAt: a.lastUsedAt ? new Date(a.lastUsedAt) : null });

export function useConnectedAppsQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.connectedApps(uid),
    queryFn: async () => (await apiFetch<{ apps: Wire[] }>('/v1/connected-apps')).apps.map(fromWire),
    enabled: !!uid,
    retry: 1,
    meta: { persist: false },
  });
}

export function useDisconnectApp() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(
    withInvalidation(queryClient, uid || null, 'disconnectApp', (_uid, id: string) => apiFetch<void>(`/v1/connected-apps/${encodeURIComponent(id)}`, { method: 'DELETE' })),
  );
}

/** The pending authorization request behind /connect?request=…: who asks, for what. Read once, never cached. */
export function useConsentRequestQuery(requestId: string | null) {
  const uid = useUid();
  return useQuery({
    queryKey: [uid, 'consentRequest', requestId] as const,
    queryFn: () => apiFetch<OAuthConsentRequest>(`/v1/connect/requests/${encodeURIComponent(requestId!)}`),
    enabled: !!uid && !!requestId,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    meta: { persist: false },
  });
}

/** Allow or decline; the answer is the address to send the browser back to the app that asked. */
export function useAnswerConsent() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(
    withInvalidation(queryClient, uid || null, 'answerConsent', (_uid, input: { requestId: string; allow: boolean; scope?: ApiTokenScope }) =>
      apiFetch<{ redirectTo: string }>(`/v1/connect/requests/${encodeURIComponent(input.requestId)}`, {
        method: 'POST',
        body: JSON.stringify({ allow: input.allow, ...(input.scope ? { scope: input.scope } : {}) }),
      }),
    ),
  );
}
