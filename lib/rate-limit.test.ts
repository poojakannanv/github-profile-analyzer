import { describe, expect, it } from "vitest";
import { clientKey, createRateLimiter } from "@/lib/rate-limit";

const T0 = 1_000_000;

describe("createRateLimiter", () => {
  it("allows up to the limit, then refuses", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
    expect(limiter.check("a", T0)).toMatchObject({ allowed: true, remaining: 2 });
    expect(limiter.check("a", T0 + 1)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.check("a", T0 + 2)).toMatchObject({ allowed: true, remaining: 0 });
    expect(limiter.check("a", T0 + 3)).toMatchObject({ allowed: false, remaining: 0, limit: 3 });
  });

  it("tracks each key separately", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("a", T0).allowed).toBe(true);
    expect(limiter.check("a", T0).allowed).toBe(false);
    expect(limiter.check("b", T0).allowed).toBe(true);
  });

  it("says how long to wait: until the oldest request leaves the window", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    limiter.check("a", T0);
    limiter.check("a", T0 + 20_000);
    expect(limiter.check("a", T0 + 30_000).retryAfterSeconds).toBe(30);
    expect(limiter.check("a", T0 + 59_500).retryAfterSeconds).toBe(1);
  });

  it("lets requests through again as old ones age out", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    limiter.check("a", T0);
    limiter.check("a", T0 + 20_000);
    expect(limiter.check("a", T0 + 59_999).allowed).toBe(false);
    // The first request is now exactly one window old, so it no longer counts.
    expect(limiter.check("a", T0 + 60_000).allowed).toBe(true);
    // The second one still does.
    expect(limiter.check("a", T0 + 60_001).allowed).toBe(false);
  });

  it("is a sliding window: a burst either side of a minute boundary is still caught", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    limiter.check("a", T0 + 59_000);
    limiter.check("a", T0 + 59_500);
    expect(limiter.check("a", T0 + 60_500).allowed).toBe(false);
  });

  it("does not extend the wait when a blocked client keeps trying", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.check("a", T0);
    for (let i = 1; i <= 50; i++) limiter.check("a", T0 + i * 1000);
    expect(limiter.check("a", T0 + 60_000).allowed).toBe(true);
  });

  it("caps the number of tracked keys, dropping expired ones first", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 3 });
    limiter.check("old-1", T0);
    limiter.check("old-2", T0);
    limiter.check("recent", T0 + 50_000);
    // Table is full. old-1 and old-2 have aged out by now; "recent" has not.
    expect(limiter.check("new", T0 + 70_000).allowed).toBe(true);
    expect(limiter.check("recent", T0 + 70_000).allowed).toBe(false);
  });

  it("still admits new keys when the table is full of live ones", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    limiter.check("a", T0);
    limiter.check("b", T0);
    expect(limiter.check("c", T0 + 1).allowed).toBe(true);
    expect(limiter.check("d", T0 + 2).allowed).toBe(true);
  });

  it("forgets everything on reset", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.check("a", T0);
    limiter.reset();
    expect(limiter.check("a", T0).allowed).toBe(true);
  });
});

describe("clientKey", () => {
  const request = (headers: Record<string, string>) =>
    new Request("https://example.com/api/analyze", { method: "POST", headers });

  it("uses the first address in x-forwarded-for", () => {
    expect(clientKey(request({ "x-forwarded-for": "203.0.113.7, 10.0.0.1, 10.0.0.2" }))).toBe(
      "203.0.113.7",
    );
    expect(clientKey(request({ "x-forwarded-for": " 203.0.113.7 " }))).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip", () => {
    expect(clientKey(request({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
  });

  it("puts requests with no address in one shared bucket", () => {
    expect(clientKey(request({}))).toBe("unknown");
    expect(clientKey(request({ "x-forwarded-for": "" }))).toBe("unknown");
  });
});
