/**
 * Rate limiting for sign-in, public forms, webhooks and write endpoints (OWASP A07).
 *
 * The in-memory limiter below is correct for ONE server process (local dev, a single VPS).
 * On serverless/multi-instance hosting (Vercel) each instance has its own memory, so swap in
 * a shared store (Upstash Redis) in the security-hardening phase. Keep the same interface.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** epoch ms when the window resets */
  resetAt: number;
}

export interface RateLimiter {
  check(key: string): Promise<RateLimitResult>;
}

export interface RateLimitRule {
  /** max requests per window */
  limit: number;
  windowMs: number;
}

/** Presets. Tune with real traffic. */
export const RATE_LIMITS = {
  signIn: { limit: 5, windowMs: 60_000 },
  publicForm: { limit: 10, windowMs: 60_000 },
  write: { limit: 60, windowMs: 60_000 },
  webhook: { limit: 600, windowMs: 60_000 },
  export: { limit: 5, windowMs: 3_600_000 },
} satisfies Record<string, RateLimitRule>;

export function createMemoryRateLimiter(
  rule: RateLimitRule,
  now: () => number = Date.now,
): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    async check(key: string) {
      const t = now();
      if (windows.size > 10_000) {
        for (const [k, w] of windows) if (w.resetAt <= t) windows.delete(k);
      }
      let w = windows.get(key);
      if (!w || w.resetAt <= t) {
        w = { count: 0, resetAt: t + rule.windowMs };
        windows.set(key, w);
      }
      w.count += 1;
      return {
        allowed: w.count <= rule.limit,
        remaining: Math.max(0, rule.limit - w.count),
        resetAt: w.resetAt,
      };
    },
  };
}
