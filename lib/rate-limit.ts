/**
 * Sliding-window rate limiter, held in memory.
 *
 * Each key (here, a client IP) keeps the timestamps of its recent requests.
 * A request is allowed while fewer than `limit` of them fall inside the last
 * `windowMs`. Unlike a fixed window that resets on the minute, this cannot
 * be gamed by sending a burst either side of the boundary.
 *
 * Scope, stated plainly: the state lives in this server process. On
 * serverless hosting each warm instance has its own copy and a cold start
 * begins empty, so this caps what one client can do to one instance rather
 * than enforcing a global quota. That is enough to stop a script or an
 * over-keen refresh from draining the GitHub and AI allowances; a shared
 * store (Redis) behind the same `check` call would make it global.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** The configured ceiling, for a RateLimit-Limit header. */
  limit: number;
  /** Requests left in the current window after this one. */
  remaining: number;
  /** Whole seconds until the next request would be allowed (0 if allowed). */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
  /** Forget everything. For tests. */
  reset(): void;
}

interface RateLimiterOptions {
  /** Maximum requests per key inside one window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Cap on tracked keys, so a flood of distinct IPs cannot grow memory without bound. */
  maxKeys?: number;
}

export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 5_000,
}: RateLimiterOptions): RateLimiter {
  const hits = new Map<string, number[]>();

  function evictIfFull(now: number) {
    if (hits.size < maxKeys) return;
    // First drop keys whose requests have all aged out of the window.
    for (const [key, stamps] of hits) {
      if (stamps.length === 0 || stamps[stamps.length - 1] <= now - windowMs) {
        hits.delete(key);
      }
    }
    // Still full: drop the oldest-inserted keys. Map iterates in insertion order.
    for (const key of hits.keys()) {
      if (hits.size < maxKeys) break;
      hits.delete(key);
    }
  }

  return {
    check(key, now = Date.now()) {
      const cutoff = now - windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);

      if (recent.length >= limit) {
        hits.set(key, recent);
        // The oldest request in the window is the next one to age out.
        const retryAfterMs = recent[0] + windowMs - now;
        return {
          allowed: false,
          limit,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        };
      }

      if (!hits.has(key)) evictIfFull(now);
      recent.push(now);
      hits.set(key, recent);
      return {
        allowed: true,
        limit,
        remaining: limit - recent.length,
        retryAfterSeconds: 0,
      };
    },

    reset() {
      hits.clear();
    },
  };
}

/**
 * Best available identifier for the caller.
 *
 * Behind Vercel (and most proxies) the client address arrives in
 * `x-forwarded-for` as "client, proxy1, proxy2"; the first entry is the
 * client. Requests with no usable header share one bucket, which errs on
 * the side of limiting rather than letting them through unmetered.
 */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first;
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}
