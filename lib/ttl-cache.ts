/**
 * Small in-memory cache with a time-to-live per entry and a size cap.
 *
 * Used to avoid repeating identical GitHub and AI calls when the same
 * profile is analysed again within a few minutes (a refresh, a retry, two
 * people looking at the same account).
 *
 * Like the rate limiter, this lives in the server process: each warm
 * serverless instance has its own copy. A miss only costs a fresh fetch, so
 * that is a missed saving, never a wrong answer.
 */

export interface TtlCache<V> {
  get(key: string, now?: number): V | undefined;
  set(key: string, value: V, now?: number): void;
  /** Number of stored entries, including any not yet swept after expiring. */
  readonly size: number;
  /** Forget everything. For tests. */
  clear(): void;
}

interface TtlCacheOptions {
  /** How long an entry stays valid, in milliseconds. */
  ttlMs: number;
  /** Maximum entries. The least recently used is evicted first. */
  maxEntries?: number;
}

export function createTtlCache<V>({
  ttlMs,
  maxEntries = 500,
}: TtlCacheOptions): TtlCache<V> {
  // Map iterates in insertion order, so re-inserting on every read keeps the
  // least recently used entry at the front.
  const entries = new Map<string, { value: V; expiresAt: number }>();

  return {
    get(key, now = Date.now()) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= now) {
        entries.delete(key);
        return undefined;
      }
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },

    set(key, value, now = Date.now()) {
      entries.delete(key);
      entries.set(key, { value, expiresAt: now + ttlMs });
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },

    get size() {
      return entries.size;
    },

    clear() {
      entries.clear();
    },
  };
}
