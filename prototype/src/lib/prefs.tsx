"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { createStore } from "./persist";
import type { Currency } from "./mock/types";
import { convert } from "./rates";

export type Theme = "dark" | "light";
export type LocaleId = "en-US" | "uk-UA" | "de-DE";

export const LOCALES: { id: LocaleId; label: string }[] = [
  { id: "en-US", label: "1,234.56" },
  { id: "uk-UA", label: "1 234,56" },
  { id: "de-DE", label: "1.234,56" },
];

export interface Prefs {
  theme: Theme;
  baseCurrency: Currency;
  locale: LocaleId;
}

const UI_DATE_LOCALE = "en-GB";

export const PREFS_KEY ="tinex-proto:prefs";
export const DEFAULT_PREFS: Prefs = { theme: "dark", baseCurrency: "UAH", locale: "uk-UA" };

const store = createStore<Prefs>(PREFS_KEY, () => DEFAULT_PREFS);

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_PREFS);
}

export function setPrefs(patch: Partial<Prefs>) {
  store.set((p) => ({ ...p, ...patch }));
  if (patch.theme) applyTheme(patch.theme);
}

/**
 * Inline script for <head>: sets the theme class before first paint so there
 * is no light/dark flash. Keep it dependency-free.
 */
export const themeInitScript = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}");var t=p.theme==="light"?"light":"dark";var r=document.documentElement;r.classList.toggle("dark",t==="dark");r.style.colorScheme=t;}catch(e){document.documentElement.classList.add("dark");}})();`;

/** Single formatter for money and dates, driven by prefs. */
export function useFormat() {
  const { baseCurrency, locale } = usePrefs();

  const money = useCallback(
    (amount: number, currency: Currency = baseCurrency, opts: { sign?: boolean } = {}) =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        signDisplay: opts.sign ? "exceptZero" : "auto",
        maximumFractionDigits: 2,
        minimumFractionDigits: Math.abs(amount) >= 10000 ? 0 : 2,
      }).format(amount),
    [baseCurrency, locale],
  );

  const toBase = useCallback((amount: number, from: Currency) => convert(amount, from, baseCurrency), [baseCurrency]);

  // Dates follow the UI language (English), not the number-format locale,
  // so month names never mix languages.
  const date = useCallback(
    (iso: string, style: "short" | "long" = "short") =>
      new Intl.DateTimeFormat(UI_DATE_LOCALE, style === "short" ? { day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)),
    [],
  );

  const time = useCallback(
    (iso: string) => new Intl.DateTimeFormat(UI_DATE_LOCALE, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)),
    [],
  );

  return useMemo(() => ({ money, toBase, date, time, baseCurrency, locale }), [money, toBase, date, time, baseCurrency, locale]);
}
