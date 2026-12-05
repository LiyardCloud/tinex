import { defaultShouldDehydrateQuery, type Query, QueryClient } from '@tanstack/react-query';
import { APP_VERSION } from '@/shared/config/version';

/**
 * Bump when the shape of cached data changes (models, query results). Together with the app version it is the
 * persisted-cache buster: after a release or a schema change the old localStorage cache is dropped, not shown.
 * 2 — finance core (marketRate, archived, budget currency, budgets / wishlists queries).
 * 3 — scheduled query includes ended (inactive) payments.
 * 4 — categories carry the v2 `iconName`; the old parent link is no longer read.
 * 5 — transactions carry `importId` (statement imports, TNX-96).
 * 6 — userSettings carry `numberFormat` (Settings, TNX-97).
 */
export const DATA_SCHEMA_VERSION = 6;
export const CACHE_BUSTER = `${APP_VERSION}+schema${DATA_SCHEMA_VERSION}`;

/** Queries opt out of localStorage with `meta: { persist: false }` (e.g. Firestore Timestamps do not survive JSON). */
export const shouldPersistQuery = (query: Query) => defaultShouldDehydrateQuery(query) && query.meta?.persist !== false;

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Fresh for 5 min — no refetch on mount/window-focus within this window
        staleTime: 5 * 60 * 1000,
        // Keep in memory (and in localStorage) for 24 hours
        gcTime: 24 * 60 * 60 * 1000,
        // Don't hammer Firestore on transient failures
        retry: 1,
        // Refetch silently in background when tab regains focus
        refetchOnWindowFocus: true,
      },
    },
  });
}
