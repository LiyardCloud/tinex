import { getFallbackRates } from '@/shared/services/currencyService';
import { log } from './log';

/** Rates per 1 USD, as the app uses them, and where they came from. */
export interface Rates {
  rates: Record<string, number>;
  source: 'live' | 'fallback';
}

export type RatesSource = () => Promise<Rates>;

const HOUR = 60 * 60 * 1000;
/** A hanging rates endpoint must not stall every request that needs rates: give up and use the last table. */
const FETCH_TIMEOUT_MS = 5000;

/**
 * Exchange rates for the server's numbers, the same table the app uses: the provider directly when the server
 * has `CURRENCY_API_KEY`, else the app's own `/api/currency` (`TINEX_RATES_URL`), else the app's fallback table.
 * Cached for an hour (or until the provider's next update); a failed fetch keeps the last table.
 */
export function ratesSource(
  env: Record<string, string | undefined> = process.env,
  fetcher: typeof fetch = fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
): RatesSource {
  let cache: (Rates & { expiresAt: number }) | null = null;
  let pending: Promise<Rates> | null = null;

  const load = async (): Promise<Rates & { expiresAt: number }> => {
    if (env.CURRENCY_API_KEY) {
      const r = await fetcher(`https://v6.exchangerate-api.com/v6/${env.CURRENCY_API_KEY}/latest/USD`, { signal: AbortSignal.timeout(timeoutMs) });
      const body = (await r.json()) as { result?: string; conversion_rates?: Record<string, number>; time_next_update_unix?: number };
      if (!r.ok || body.result !== 'success' || !body.conversion_rates) throw new Error('rates provider failed');
      const next = (body.time_next_update_unix ?? 0) * 1000;
      return { rates: body.conversion_rates, source: 'live', expiresAt: next > Date.now() ? next : Date.now() + HOUR };
    }
    if (env.TINEX_RATES_URL) {
      const r = await fetcher(env.TINEX_RATES_URL, { signal: AbortSignal.timeout(timeoutMs) });
      const body = (await r.json()) as { success?: boolean; rates?: Record<string, number>; expiresAt?: number };
      if (!r.ok || !body.success || !body.rates) throw new Error('app rates failed');
      return { rates: body.rates, source: 'live', expiresAt: body.expiresAt && body.expiresAt > Date.now() ? body.expiresAt : Date.now() + HOUR };
    }
    return { rates: getFallbackRates(), source: 'fallback', expiresAt: Date.now() + HOUR };
  };

  return async () => {
    if (cache && Date.now() < cache.expiresAt) return cache;
    pending ??= load()
      .then((r) => (cache = r))
      .catch((err) => {
        log('warn', 'rates fetch failed', { error: (err as Error).message });
        // Keep the last table for a while rather than asking again on every request.
        cache = { ...(cache ?? { rates: getFallbackRates(), source: 'fallback' as const }), expiresAt: Date.now() + 10 * 60 * 1000 };
        return cache;
      })
      .finally(() => (pending = null));
    return pending;
  };
}

/** Fixed rates (tests). */
export const fixedRates =
  (rates: Record<string, number>): RatesSource =>
  async () => ({ rates, source: 'live' });
