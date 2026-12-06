'use client';

import { useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import type { Transaction } from '@/core/models';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import { transactionRepository } from '@/core/repositories/TransactionRepository';
import { countReads, useUid } from './queries';
import { decideSync, SYNC_MIN_INTERVAL_MS, syncCursor } from './tx-sync';

/**
 * Picks up transactions changed on another device without reading the whole list (TNX-121). Runs when the app
 * opens, when the tab comes back and on screen changes, at most every 30 s: a `count()` plus the documents changed
 * since the newest change we hold — 2 reads when nothing changed. New and edited transactions are merged into the
 * cache; a deletion elsewhere (the count does not match) reads the list again. Mounted once, in AppDataProvider.
 */
export function useTransactionsSync(): void {
  const uid = useUid();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const restoring = useIsRestoring();
  /** Start of the last check, for the throttle. */
  const lastCheck = useRef(0);
  /** Start of the last check that left the cache matching the server (client clock). */
  const syncedAt = useRef(0);
  const running = useRef(false);

  const check = useCallback(async () => {
    if (!uid || running.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const key = QUERY_KEYS.transactions(uid);
    const state = queryClient.getQueryState<Transaction[]>(key);
    const cached = state?.data;
    // No list yet (the first read is the check), a read in flight, or own writes still saving: nothing to compare.
    if (!cached || state.fetchStatus !== 'idle' || queryClient.isMutating() > 0) return;
    const now = Date.now();
    // A full read is as good as a check.
    if (now - Math.max(lastCheck.current, state.dataUpdatedAt) < SYNC_MIN_INTERVAL_MS) return;
    lastCheck.current = now;
    running.current = true;
    try {
      const [count, changed] = await Promise.all([
        transactionRepository.countForUser(uid),
        transactionRepository.getChangedSince(uid, syncCursor(cached, Math.max(syncedAt.current, state.dataUpdatedAt), new Date(now))),
      ]);
      countReads('sync', Math.max(Math.ceil(count / 1000), 1) + Math.max(changed.length, 1));
      // The cache moved meanwhile (own write patched it, or a read landed): the answer may not fit it any more.
      if (queryClient.getQueryData(key) !== cached || queryClient.isMutating() > 0) return;
      const decision = decideSync(cached, changed, count);
      if (decision.kind !== 'full') syncedAt.current = now;
      if (decision.kind === 'same') return;
      if (decision.kind === 'full') {
        await queryClient.invalidateQueries({ queryKey: key, refetchType: 'all' });
      } else {
        // Keep the time of the last full read, like the write patches (queries.ts TRANSACTIONS_STALE_MS).
        queryClient.setQueryData<Transaction[]>(key, decision.list, { updatedAt: state.dataUpdatedAt });
      }
      // Balances moved with them.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.accounts(uid) });
    } catch (error) {
      // Offline or the quota: the cached list stays; the next trigger tries again.
      console.warn('Transactions sync failed', error);
    } finally {
      running.current = false;
    }
  }, [queryClient, uid]);

  // App open (once the persisted cache is restored) / sign-in, then every screen change.
  useEffect(() => {
    if (!restoring) void check();
  }, [check, pathname, restoring]);

  // Back to the tab or back online.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    const onOnline = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [check]);
}
