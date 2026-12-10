import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeProfile, makeRepo } from "@/lib/test-fixtures";

/**
 * Tests for the POST /api/analyze handler itself: validation, caching,
 * rate limiting and the degraded-AI path. GitHub and the AI provider are
 * stubbed, so these exercise the route's own decisions and nothing else.
 */
const github = vi.hoisted(() => ({
  getUserProfile: vi.fn(),
  getUserRepos: vi.fn(),
  getLanguageBreakdown: vi.fn(),
}));
const ai = vi.hoisted(() => ({
  isAiConfigured: vi.fn(),
  generateUkAnalysis: vi.fn(),
}));

vi.mock("@/lib/github", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/github")>()),
  ...github,
}));
vi.mock("@/lib/ai", () => ai);

import { POST } from "@/app/api/analyze/route";
import { ANALYZE_LIMIT, analysisCache, analyzeLimiter } from "@/lib/analyze-guards";
import { GithubFetchError } from "@/lib/github";

const profile = makeProfile({ login: "octocat" });
const topRepos = [makeRepo({ name: "hello-world" })];
const languages = [{ language: "TypeScript", bytes: 100, percent: 100 }];

function post(body: unknown, ip = "203.0.113.1") {
  return POST(
    new Request("https://example.com/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  analysisCache.clear();
  analyzeLimiter.reset();

  github.getUserProfile.mockResolvedValue(profile);
  github.getUserRepos.mockResolvedValue(topRepos);
  github.getLanguageBreakdown.mockResolvedValue(languages);
  ai.isAiConfigured.mockReturnValue(true);
  ai.generateUkAnalysis.mockResolvedValue("## Snapshot\nA developer.");
});

describe("POST /api/analyze: input", () => {
  it("rejects a body that is not JSON", async () => {
    const res = await post("not json");
    expect(res.status).toBe(400);
    expect(github.getUserProfile).not.toHaveBeenCalled();
  });

  it("rejects a missing or non-string username", async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ username: 42 })).status).toBe(400);
  });

  it("rejects an invalid username with the validator's message", async () => {
    const res = await post({ username: "not a user" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Only letters, numbers and hyphens are allowed.",
    });
    expect(github.getUserProfile).not.toHaveBeenCalled();
  });
});

describe("POST /api/analyze: success", () => {
  it("returns the profile, repos, languages and AI summary", async () => {
    const res = await post({ username: "octocat" });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(await res.json()).toEqual({
      profile,
      topRepos,
      languages,
      aiSummary: "## Snapshot\nA developer.",
      aiError: null,
    });
    expect(github.getLanguageBreakdown).toHaveBeenCalledWith("octocat", topRepos);
  });

  it("trims the username before using it", async () => {
    await post({ username: "  octocat  " });
    expect(github.getUserProfile).toHaveBeenCalledWith("octocat");
  });
});

describe("POST /api/analyze: degraded AI", () => {
  it("still returns 200 with the GitHub data when the AI call fails", async () => {
    ai.generateUkAnalysis.mockRejectedValue(new Error("model not found"));
    const res = await post({ username: "octocat" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      profile,
      aiSummary: null,
      aiError: "model not found",
    });
  });

  it("skips the AI call entirely when no key is configured", async () => {
    ai.isAiConfigured.mockReturnValue(false);
    const body = await (await post({ username: "octocat" })).json();
    expect(body.aiSummary).toBeNull();
    expect(body.aiError).toMatch(/not configured/i);
    expect(ai.generateUkAnalysis).not.toHaveBeenCalled();
  });
});

describe("POST /api/analyze: GitHub errors", () => {
  it.each([
    [404, "No GitHub user named \"ghost\" was found."],
    [429, "GitHub rate limit reached."],
    [500, "Failed to reach the GitHub API."],
  ])("passes a GithubFetchError through as HTTP %i", async (status, message) => {
    github.getUserProfile.mockRejectedValue(
      new GithubFetchError(message, status as 404 | 429 | 500),
    );
    const res = await post({ username: "ghost" });
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: message });
  });

  it("hides the details of an unexpected error behind a generic 500", async () => {
    github.getUserProfile.mockRejectedValue(new Error("secret internal detail"));
    const res = await post({ username: "octocat" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret internal detail");
  });

  it("does not cache a failure", async () => {
    github.getUserProfile.mockRejectedValueOnce(new GithubFetchError("nope", 500));
    expect((await post({ username: "octocat" })).status).toBe(500);
    expect((await post({ username: "octocat" })).status).toBe(200);
  });
});

describe("POST /api/analyze: caching", () => {
  it("serves a repeat analysis from the cache without calling GitHub or the AI", async () => {
    await post({ username: "octocat" });
    const res = await post({ username: "octocat" });

    expect(res.headers.get("x-cache")).toBe("HIT");
    expect((await res.json()).aiSummary).toBe("## Snapshot\nA developer.");
    expect(github.getUserProfile).toHaveBeenCalledTimes(1);
    expect(ai.generateUkAnalysis).toHaveBeenCalledTimes(1);
  });

  it("treats usernames case-insensitively", async () => {
    await post({ username: "octocat" });
    const res = await post({ username: "OctoCat" });
    expect(res.headers.get("x-cache")).toBe("HIT");
    expect(github.getUserProfile).toHaveBeenCalledTimes(1);
  });

  it("keeps different users apart", async () => {
    await post({ username: "octocat" });
    const res = await post({ username: "someone-else" });
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(github.getUserProfile).toHaveBeenCalledTimes(2);
  });

  it("after an AI failure, reuses the GitHub data and retries only the AI", async () => {
    ai.generateUkAnalysis.mockRejectedValueOnce(new Error("provider down"));
    const first = await (await post({ username: "octocat" })).json();
    expect(first.aiSummary).toBeNull();

    const res = await post({ username: "octocat" });
    expect(res.headers.get("x-cache")).toBe("PARTIAL");
    expect(await res.json()).toMatchObject({
      aiSummary: "## Snapshot\nA developer.",
      aiError: null,
    });
    expect(github.getUserProfile).toHaveBeenCalledTimes(1);
    expect(ai.generateUkAnalysis).toHaveBeenCalledTimes(2);
  });
});

describe("POST /api/analyze: rate limiting", () => {
  /** A different username each time, so nothing is served from the cache. */
  const fresh = (i: number, ip?: string) => post({ username: `user-${i}` }, ip);

  it("returns 429 with Retry-After once a client exceeds the limit", async () => {
    for (let i = 0; i < ANALYZE_LIMIT; i++) {
      expect((await fresh(i)).status).toBe(200);
    }
    const res = await fresh(ANALYZE_LIMIT);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).error).toMatch(/too many/i);
    expect(github.getUserProfile).toHaveBeenCalledTimes(ANALYZE_LIMIT);
  });

  it("limits each client separately", async () => {
    for (let i = 0; i < ANALYZE_LIMIT; i++) await fresh(i, "203.0.113.1");
    expect((await fresh(100, "203.0.113.1")).status).toBe(429);
    expect((await fresh(101, "198.51.100.9")).status).toBe(200);
  });

  it("does not count cache hits, so re-reading a report is always free", async () => {
    await post({ username: "octocat" });
    for (let i = 0; i < ANALYZE_LIMIT * 3; i++) {
      expect((await post({ username: "octocat" })).status).toBe(200);
    }
    expect(github.getUserProfile).toHaveBeenCalledTimes(1);
  });

  it("still serves cached reports to a client that is rate limited", async () => {
    await post({ username: "octocat" });
    for (let i = 0; i < ANALYZE_LIMIT; i++) await fresh(i);
    expect((await fresh(999)).status).toBe(429);
    expect((await post({ username: "octocat" })).status).toBe(200);
  });

  it("does not count invalid input against the limit", async () => {
    for (let i = 0; i < ANALYZE_LIMIT * 2; i++) await post({ username: "not valid!" });
    expect((await post({ username: "octocat" })).status).toBe(200);
  });
});
