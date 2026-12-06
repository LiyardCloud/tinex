/**
 * Fixed-window request limit per caller (API token id or Firebase uid), in memory: one process serves the API.
 * The limit protects the Firestore quota of the free plan from a runaway client.
 */
export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  /** Seconds until the window resets. */
  resetIn: number;
}

export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    readonly limit: number,
    readonly windowMs: number,
  ) {}

  hit(key: string, now = Date.now()): RateLimitResult {
    let w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) {
      w = { start: now, count: 0 };
      this.windows.set(key, w);
      if (this.windows.size > 10_000) this.sweep(now);
    }
    w.count += 1;
    const resetIn = Math.ceil((w.start + this.windowMs - now) / 1000);
    return { ok: w.count <= this.limit, remaining: Math.max(this.limit - w.count, 0), resetIn };
  }

  private sweep(now: number): void {
    for (const [k, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(k);
  }
}
