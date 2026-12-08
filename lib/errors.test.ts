import { describe, expect, it } from "vitest";
import { classifyHttpError, networkError } from "@/lib/errors";

describe("classifyHttpError", () => {
  it("treats 404 as a dead end: no retry", () => {
    const error = classifyHttpError(404, { error: "whatever the server said" });
    expect(error.kind).toBe("not_found");
    expect(error.retryable).toBe(false);
  });

  it("treats 429 as transient and passes the server message through", () => {
    const error = classifyHttpError(429, { error: "GitHub rate limit reached." });
    expect(error.kind).toBe("rate_limit");
    expect(error.retryable).toBe(true);
    expect(error.message).toBe("GitHub rate limit reached.");
  });

  it("treats 403 as blocked: no retry", () => {
    const error = classifyHttpError(403, null);
    expect(error.kind).toBe("forbidden");
    expect(error.retryable).toBe(false);
  });

  it.each([500, 502, 503])("treats %i as a retryable server error", (status) => {
    const error = classifyHttpError(status, null);
    expect(error.kind).toBe("server");
    expect(error.retryable).toBe(true);
  });

  it("falls back to 'unknown' for other 4xx responses, without retry", () => {
    const error = classifyHttpError(418, null);
    expect(error.kind).toBe("unknown");
    expect(error.retryable).toBe(false);
  });

  it("always has a message, even when the body is missing or malformed", () => {
    for (const body of [null, {}, { error: 42 }]) {
      for (const status of [404, 429, 403, 500, 418, 302]) {
        const error = classifyHttpError(status, body);
        expect(error.title.length).toBeGreaterThan(0);
        expect(error.message.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("networkError", () => {
  it("is retryable", () => {
    expect(networkError()).toMatchObject({ kind: "network", retryable: true });
  });
});
