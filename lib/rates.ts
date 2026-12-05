"use client";

import { useEffect, useSyncExternalStore } from "react";
import { fetchExchangeRates, getFallbackRates } from "@/shared/services/currencyService";
import type { Currency } from "./view-types";

// Synchronous conversion for display (useFormat().toBase). Rates are per 1 USD, as
// /api/currency returns them; the fallback table is used until the first fetch lands.
let rates: Record<string, number> = getFallbackRates();
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load() {
  loading ??= fetchExchangeRates().then((r) => {
    rates = r;
    listeners.forEach((l) => l());
  });
  return loading;
}

/** Converts with the given per-USD table; unknown currencies are left as is. */
export function convertWith(table: Record<string, number>, amount: number, from: Currency, to: Currency): number {
  if (from === to) return amount;
  const f = table[from];
  const t = table[to];
  if (!f || !t) return amount;
  return (amount / f) * t;
}

/** Converts with the latest known rates. */
export const convert = (amount: number, from: Currency, to: Currency): number => convertWith(rates, amount, from, to);

/** Re-renders the caller once live rates replace the fallback table. */
export function useRates(): Record<string, number> {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => rates,
    () => rates,
  );
}
