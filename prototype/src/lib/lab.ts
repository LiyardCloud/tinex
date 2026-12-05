"use client";

import { useEffect, useState } from "react";

/**
 * Brainstorm switches: pick a design option by URL, e.g. `/?hero=b&desk=d2`.
 * Prototype-only — lets the board show several options of one screen without
 * extra routes. Unknown values fall back to the default.
 */
export function useLab<T extends string>(key: string, options: readonly T[], fallback: T): T {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    const read = () => {
      const v = new URLSearchParams(window.location.search).get(key) as T | null;
      setValue(v && options.includes(v) ? v : fallback);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [key, options, fallback]);
  return value;
}
