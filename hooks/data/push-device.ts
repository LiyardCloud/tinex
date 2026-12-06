'use client';

import { apiFetch } from './tinex-api';

/**
 * This device's web push subscription on the Tinex server (TNX-128). Kept apart from the hooks: AuthProvider calls
 * `unsubscribeThisDevice` on sign-out and must not import the query hooks (they import AuthProvider).
 */
export const fetchPushKey = async (): Promise<string> => (await apiFetch<{ publicKey: string }>('/v1/push/key')).publicKey;

/** Saves this device's subscription on the server (idempotent: the same endpoint replaces its copy). */
export const savePushSubscription = (sub: PushSubscriptionJSON, device: string): Promise<{ id: string }> =>
  apiFetch('/v1/push/subscriptions', { method: 'POST', body: JSON.stringify({ ...sub, device }) });

export const removePushSubscription = (endpoint: string): Promise<void> =>
  apiFetch('/v1/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint }) });

/**
 * Sign out: this device stops getting the account's notifications. Best effort and quick: a slow or offline server
 * must not hold the sign-out (the server drops the copy itself once the push service says it is gone).
 */
export async function unsubscribeThisDevice(timeoutMs = 3000): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const work = (async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await removePushSubscription(sub.endpoint).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  })();
  await Promise.race([work.catch(() => undefined), new Promise((r) => setTimeout(r, timeoutMs))]);
}
