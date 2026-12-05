/** localStorage helpers that never throw (private mode, blocked storage). */
export function readJSON<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: data lives in memory for this session only.
  }
}

/**
 * Tiny external store for useSyncExternalStore.
 * Server snapshot is null, so the first client render matches SSR and
 * the persisted state appears right after hydration.
 */
export function createStore<T>(key: string, init: () => T, isValid: (v: T) => boolean = () => true) {
  let state: T | null = null;
  const listeners = new Set<() => void>();

  const load = (): T => {
    if (state) return state;
    const saved = readJSON<T>(key);
    state = saved && isValid(saved) ? saved : init();
    if (!saved || !isValid(saved)) writeJSON(key, state);
    return state;
  };

  return {
    getSnapshot: (): T => load(),
    getServerSnapshot: (): T | null => null,
    subscribe(fn: () => void) {
      listeners.add(fn);
      const onStorage = (e: StorageEvent) => {
        if (e.key !== key) return;
        state = null;
        listeners.forEach((l) => l());
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(fn);
        window.removeEventListener("storage", onStorage);
      };
    },
    set(next: T | ((prev: T) => T)) {
      const prev = load();
      state = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      writeJSON(key, state);
      listeners.forEach((l) => l());
    },
  };
}
