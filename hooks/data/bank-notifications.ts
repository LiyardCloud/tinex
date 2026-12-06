'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import type { Currency, Transaction } from '@/core/models';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import { withInvalidation } from './invalidation';
import { countReads, useUid } from './queries';
import { apiFetch } from './tinex-api';
import { SYNC_MARGIN_MS } from './tx-sync';

/**
 * Bank notifications (TNX-131/132) on the Tinex server: the «source + card → account» rules and the notifications
 * waiting for an account. Saving a rule or picking an account adds the waiting ones as transactions there; the new
 * transactions are then read as changes (`updatedAt` past the moment the write started), not as the whole list.
 */

export type BankSource = 'privat24' | 'monobank' | 'bybit';

export interface BankRule {
  id: string;
  source: BankSource;
  sourceName: string;
  card: string | null;
  accountId: string;
}

export interface PendingBankNotification {
  id: string;
  sourceName: string;
  title: string;
  text: string;
  receivedAt: Date;
  reason?: 'no_rule' | 'no_category';
  parsed: { type: 'expense' | 'income'; amount: number; currency: Currency; description: string; card: string | null; date: Date };
}

type PendingWire = Omit<PendingBankNotification, 'receivedAt' | 'parsed'> & {
  receivedAt: string;
  parsed: Omit<PendingBankNotification['parsed'], 'date'> & { date: string };
};

/** Waiting notifications, newest first (one server read; Home shows the count in Needs attention). */
export function usePendingBankNotificationsQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.bankPending(uid),
    queryFn: async () =>
      (await apiFetch<{ data: PendingWire[] }>('/v1/bank-notifications')).data.map((n) => ({
        ...n,
        receivedAt: new Date(n.receivedAt),
        parsed: { ...n.parsed, date: new Date(n.parsed.date) },
      })),
    enabled: !!uid,
    retry: 1,
    meta: { persist: false },
  });
}

export function useBankRulesQuery() {
  const uid = useUid();
  return useQuery({
    queryKey: QUERY_KEYS.bankRules(uid),
    queryFn: async () => (await apiFetch<{ data: BankRule[] }>('/v1/bank-notifications/rules')).data,
    enabled: !!uid,
    retry: 1,
    meta: { persist: false },
  });
}

/** Transactions the server wrote since `since` (the ones a rule just added), read as changes. */
async function changedSince(uid: string, since: number): Promise<Transaction[]> {
  const changed = await transactionRepository.getChangedSince(uid, new Date(since - SYNC_MARGIN_MS));
  countReads('bank', Math.max(changed.length, 1));
  return changed;
}

export type SetBankRuleInput =
  /** Pick the account of a waiting notification: saves the rule of its source and card. */
  | { notificationId: string; accountId: string }
  /** Move an existing rule. */
  | { ruleId: string; accountId: string };

/** Saves a rule (from a waiting notification or an existing rule); the waiting notifications it covers are added. */
export function useSetBankRule() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(
    withInvalidation(
      queryClient,
      uid || null,
      'setBankRule',
      async (u, input: SetBankRuleInput) => {
        const started = Date.now();
        const added =
          'notificationId' in input
            ? (await apiFetch<{ added: number }>(`/v1/bank-notifications/${encodeURIComponent(input.notificationId)}/account`, { method: 'POST', body: JSON.stringify({ accountId: input.accountId }) })).added
            : (await apiFetch<{ added: number }>(`/v1/bank-notifications/rules/${encodeURIComponent(input.ruleId)}`, { method: 'PATCH', body: JSON.stringify({ accountId: input.accountId }) })).added;
        return { added, changed: added > 0 ? await changedSince(u, started) : [] };
      },
      (_cached, result) => (result.changed.length ? { put: result.changed } : {}),
    ),
  );
}

export function useDeleteBankRule() {
  const queryClient = useQueryClient();
  const uid = useUid();
  return useMutation(
    withInvalidation(queryClient, uid || null, 'deleteBankRule', (_uid, id: string) => apiFetch<void>(`/v1/bank-notifications/rules/${encodeURIComponent(id)}`, { method: 'DELETE' })),
  );
}
