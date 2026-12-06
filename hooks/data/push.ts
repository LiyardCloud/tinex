'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { withInvalidation } from './invalidation';
import { useUid } from './queries';
import { apiFetch } from './tinex-api';

export * from './push-device';

/**
 * Web push on the Tinex server (TNX-128). The subscription itself lives in the browser (PushManager); the server keeps
 * a copy to send to. Nothing here is cached: the card asks the browser for its state.
 */
export interface PushTestResult {
  sent: number;
  removed: number;
  failed: number;
}

/** Sends the test message to every device of the signed-in user. */
export function useSendTestPush() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(withInvalidation(queryClient, uid || null, 'sendTestPush', () => apiFetch<PushTestResult>('/v1/push/test', { method: 'POST' })));
}
