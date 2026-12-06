"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { createStore } from "./persist";
import type { Currency } from "./view-types";
import { convertWith, useRates } from "./rates";
import { dateFmt } from "@/lib/date-format";
import type { DateFormat, NumberFormat } from "@/core/models";
import { PREFS_KEY } from "./theme-script";

export { PREFS_KEY, themeInitScript } from "./theme-script";

export type Theme = "dark" | "light";
/** Number format (Settings → Preferences); stored in userSettings as `numberFormat`. */
export type LocaleId = NumberFormat;

export const LOCALES: { id: LocaleId; label: string }[] = [
  { id: "en-US", label: "1,234.56" },
  { id: "uk-UA", label: "1 234,56" },
  { id: "de-DE", label: "1.234,56" },
];

export interface Prefs {
  theme: Theme;
  baseCurrency: Currency;
  locale: LocaleId;
  /** How date fields write a day (TNX-126); stored in userSettings as `dateFormat`. */
  dateFormat: DateFormat;
}

// Display prefs, kept on the device. Theme lives only here (per device, applied before first paint by
// themeInitScript); base currency and number format are the user's settings, copied here by AppDataProvider.
export const DEFAULT_PREFS: Prefs = { theme: "dark", baseCurrency: "UAH", locale: "uk-UA", dateFormat: "dmy" };

const store = createStore<Prefs>(PREFS_KEY, () => DEFAULT_PREFS);

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

const Override = createContext<Partial<Prefs> | null>(null);

/** Fixed prefs for a subtree, not saved (landing shows demo money in USD whatever the user picked). */
export function PrefsOverride({ value, children }: { value: Partial<Prefs>; children: React.ReactNode }) {
  return <Override.Provider value={value}>{children}</Override.Provider>;
}

export function usePrefs(): Prefs {
  const p = useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_PREFS);
  const override = useContext(Override);
  // Prefs saved before a field existed (dateFormat, TNX-126) take its default.
  return useMemo(() => ({ ...DEFAULT_PREFS, ...p, ...override }), [p, override]);
}

export function setPrefs(patch: Partial<Prefs>) {
  store.set((p) => ({ ...p, ...patch }));
  if (patch.theme) applyTheme(patch.theme);
}

/** Narrow currency symbol ("₴", "$", "€"; the code when there is none). */
export function currencySymbol(currency: Currency): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
}

/** Single formatter for money and dates, driven by prefs. */
export function useFormat() {
  const { baseCurrency, locale } = usePrefs();
  const rates = useRates();

  const money = useCallback(
    (amount: number, currency: Currency = baseCurrency, opts: { sign?: boolean; whole?: boolean } = {}) =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        // Narrow symbol ("₴", "$", "€"): Node and browsers agree on it, so SSR and hydration print the same text
        // (uk-UA "symbol" is "₴" in Node but "грн" in Chrome).
        currencyDisplay: "narrowSymbol",
        signDisplay: opts.sign ? "exceptZero" : "auto",
        maximumFractionDigits: opts.whole ? 0 : 2,
        minimumFractionDigits: opts.whole ? 0 : 2,
      }).format(amount),
    [baseCurrency, locale],
  );

  /** Short axis labels: 1.2K, 3.4M. */
  const compact = useCallback(
    (value: number) => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value),
    [locale],
  );

  const toBase = useCallback((amount: number, from: Currency) => convertWith(rates, amount, from, baseCurrency), [baseCurrency, rates]);

  // Dates follow the UI language (English), not the number-format locale,
  // so month names never mix languages.
  const date = useCallback(
    (iso: string, style: "short" | "long" = "short") =>
      dateFmt(style === "short" ? { day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)),
    [],
  );

  const time = useCallback(
    (iso: string) => dateFmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)),
    [],
  );

  return useMemo(
    () => ({ money, compact, toBase, date, time, baseCurrency, locale }),
    [money, compact, toBase, date, time, baseCurrency, locale],
  );
}
