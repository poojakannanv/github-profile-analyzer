import { describe, expect, it } from "vitest";
import { createTtlCache } from "@/lib/ttl-cache";

const T0 = 1_000_000;

describe("createTtlCache", () => {
  it("returns what was stored", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    cache.set("a", 1, T0);
    expect(cache.get("a", T0)).toBe(1);
    expect(cache.get("missing", T0)).toBeUndefined();
  });

  it("expires an entry once its time is up", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    cache.set("a", 1, T0);
    expect(cache.get("a", T0 + 999)).toBe(1);
    expect(cache.get("a", T0 + 1000)).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it("does not extend an entry's life when it is read", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    cache.set("a", 1, T0);
    cache.get("a", T0 + 900);
    expect(cache.get("a", T0 + 1000)).toBeUndefined();
  });

  it("restarts the clock when an entry is overwritten", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    cache.set("a", 1, T0);
    cache.set("a", 2, T0 + 900);
    expect(cache.get("a", T0 + 1500)).toBe(2);
    expect(cache.size).toBe(1);
  });

  it("evicts the least recently used entry when full", () => {
    const cache = createTtlCache<number>({ ttlMs: 60_000, maxEntries: 2 });
    cache.set("a", 1, T0);
    cache.set("b", 2, T0);
    cache.get("a", T0); // "a" is now the most recently used
    cache.set("c", 3, T0);
    expect(cache.get("b", T0)).toBeUndefined();
    expect(cache.get("a", T0)).toBe(1);
    expect(cache.get("c", T0)).toBe(3);
    expect(cache.size).toBe(2);
  });

  it("can store falsy values and tell them apart from a miss", () => {
    const cache = createTtlCache<number | null>({ ttlMs: 1000 });
    cache.set("zero", 0, T0);
    cache.set("null", null, T0);
    expect(cache.get("zero", T0)).toBe(0);
    expect(cache.get("null", T0)).toBeNull();
  });

  it("forgets everything on clear", () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    cache.set("a", 1, T0);
    cache.clear();
    expect(cache.get("a", T0)).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});
