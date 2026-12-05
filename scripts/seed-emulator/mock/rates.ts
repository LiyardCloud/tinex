// Frozen copy of prototype/src/lib/rates.ts (tag prototype-v2-final): the seed's fixed rates.
import type { Currency } from "./types";

/** Fixed mock rates. The prototype never calls a rates API. */
export const RATES_TO_UAH: Record<Currency, number> = {
  UAH: 1,
  USD: 41.5,
  EUR: 45.2,
};

export function convert(amount: number, from: Currency, to: Currency): number {
  if (from === to) return amount;
  return (amount * RATES_TO_UAH[from]) / RATES_TO_UAH[to];
}
