import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeRepo } from "@/lib/test-fixtures";

/**
 * The GitHub client is replaced with stubs, so these tests never touch the
 * network. They cover what lib/github.ts adds on top of Octokit: mapping to
 * domain types, fork filtering, ordering, language aggregation, and turning
 * HTTP failures into GithubFetchError with the right status.
 */
const api = vi.hoisted(() => ({
  getByUsername: vi.fn(),
  listForUser: vi.fn(),
  listLanguages: vi.fn(),
}));

vi.mock("@octokit/rest", () => ({
  Octokit: class {
    users = { getByUsername: api.getByUsername };
    repos = { listForUser: api.listForUser, listLanguages: api.listLanguages };
  },
}));

import {
  GithubFetchError,
  LANGUAGE_TOP_N,
  TOP_REPOS_LIMIT,
  getLanguageBreakdown,
  getUserProfile,
  getUserRepos,
} from "@/lib/github";

/** An error shaped like the ones Octokit throws. */
function httpError(status: number): Error & { status: number } {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

function apiRepo(overrides: Record<string, unknown> = {}) {
  return {
    name: "repo",
    description: "A repo",
    html_url: "https://github.com/octocat/repo",
    stargazers_count: 0,
    forks_count: 0,
    language: "TypeScript",
    topics: ["nextjs"],
    updated_at: "2026-01-01T00:00:00Z",
    fork: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getUserProfile", () => {
  it("maps the API response onto the domain type", async () => {
    api.getByUsername.mockResolvedValue({
      data: {
        login: "octocat",
        name: "Octo Cat",
        avatar_url: "https://example.com/a.png",
        bio: "Hello",
        followers: 3,
        following: 4,
        public_repos: 5,
        location: "London",
        blog: "octo.cat",
        created_at: "2020-12-01T00:00:00Z",
        some_other_field: "ignored",
      },
    });

    expect(await getUserProfile("octocat")).toEqual({
      login: "octocat",
      name: "Octo Cat",
      avatarUrl: "https://example.com/a.png",
      bio: "Hello",
      followers: 3,
      following: 4,
      publicRepos: 5,
      location: "London",
      blog: "octo.cat",
      createdAt: "2020-12-01T00:00:00Z",
    });
    expect(api.getByUsername).toHaveBeenCalledWith({ username: "octocat" });
  });

  it("turns a 404 into a not-found error naming the user", async () => {
    api.getByUsername.mockRejectedValue(httpError(404));
    const error = await getUserProfile("nobody-here").catch((e) => e);
    expect(error).toBeInstanceOf(GithubFetchError);
    expect(error.status).toBe(404);
    expect(error.message).toContain("nobody-here");
  });

  it.each([403, 429])("turns a %i into a rate-limit error", async (status) => {
    api.getByUsername.mockRejectedValue(httpError(status));
    await expect(getUserProfile("octocat")).rejects.toMatchObject({ status: 429 });
  });

  it("turns a rejected token (401) into a 500 that says what is wrong", async () => {
    api.getByUsername.mockRejectedValue(httpError(401));
    const error = await getUserProfile("octocat").catch((e) => e);
    expect(error).toBeInstanceOf(GithubFetchError);
    expect(error.status).toBe(500);
    expect(error.message).toMatch(/token/i);
    expect(console.error).toHaveBeenCalled();
  });

  it("turns anything else into a generic 500", async () => {
    api.getByUsername.mockRejectedValue(new Error("socket hang up"));
    await expect(getUserProfile("octocat")).rejects.toMatchObject({ status: 500 });
  });
});

describe("getUserRepos", () => {
  it("drops forks: they are not the user's own work", async () => {
    api.listForUser.mockResolvedValue({
      data: [apiRepo({ name: "mine" }), apiRepo({ name: "forked", fork: true })],
    });
    expect((await getUserRepos("octocat")).map((r) => r.name)).toEqual(["mine"]);
  });

  it("sorts by stars, breaking ties by most recently updated", async () => {
    api.listForUser.mockResolvedValue({
      data: [
        apiRepo({ name: "old-tie", stargazers_count: 2, updated_at: "2024-01-01T00:00:00Z" }),
        apiRepo({ name: "unstarred", stargazers_count: 0 }),
        apiRepo({ name: "popular", stargazers_count: 9 }),
        apiRepo({ name: "new-tie", stargazers_count: 2, updated_at: "2026-01-01T00:00:00Z" }),
      ],
    });
    expect((await getUserRepos("octocat")).map((r) => r.name)).toEqual([
      "popular",
      "new-tie",
      "old-tie",
      "unstarred",
    ]);
  });

  it("keeps only the top repos", async () => {
    api.listForUser.mockResolvedValue({
      data: Array.from({ length: 30 }, (_, i) =>
        apiRepo({ name: `r${i}`, stargazers_count: i }),
      ),
    });
    const repos = await getUserRepos("octocat");
    expect(repos).toHaveLength(TOP_REPOS_LIMIT);
    expect(repos[0].name).toBe("r29");
  });

  it("maps fields and fills in missing ones", async () => {
    api.listForUser.mockResolvedValue({
      data: [
        {
          name: "bare",
          html_url: "https://github.com/octocat/bare",
          fork: false,
          description: null,
          language: null,
        },
      ],
    });
    const [repo] = await getUserRepos("octocat");
    expect(repo).toMatchObject({
      name: "bare",
      url: "https://github.com/octocat/bare",
      description: null,
      language: null,
      stars: 0,
      forks: 0,
      topics: [],
    });
    expect(Number.isNaN(Date.parse(repo.updatedAt))).toBe(false);
  });

  it("treats a 404 as 'no repos yet' rather than an error", async () => {
    api.listForUser.mockRejectedValue(httpError(404));
    expect(await getUserRepos("octocat")).toEqual([]);
  });

  it("turns a rate limit into a 429", async () => {
    api.listForUser.mockRejectedValue(httpError(403));
    await expect(getUserRepos("octocat")).rejects.toMatchObject({ status: 429 });
  });
});

describe("getLanguageBreakdown", () => {
  const twoRepos = [makeRepo({ name: "a" }), makeRepo({ name: "b" })];

  it("returns nothing, and calls nothing, when there are no repos", async () => {
    expect(await getLanguageBreakdown("octocat", [])).toEqual([]);
    expect(api.listLanguages).not.toHaveBeenCalled();
  });

  it("sums bytes per language across repos, largest first", async () => {
    api.listLanguages
      .mockResolvedValueOnce({ data: { TypeScript: 600, CSS: 100 } })
      .mockResolvedValueOnce({ data: { TypeScript: 200, Python: 100 } });

    const breakdown = await getLanguageBreakdown("octocat", twoRepos);
    expect(breakdown).toEqual([
      { language: "TypeScript", bytes: 800, percent: 80 },
      { language: "CSS", bytes: 100, percent: 10 },
      { language: "Python", bytes: 100, percent: 10 },
    ]);
    expect(api.listLanguages).toHaveBeenCalledWith({ owner: "octocat", repo: "a" });
    expect(api.listLanguages).toHaveBeenCalledWith({ owner: "octocat", repo: "b" });
  });

  it("folds everything past the top languages into 'Other'", async () => {
    const many = Object.fromEntries(
      Array.from({ length: LANGUAGE_TOP_N + 3 }, (_, i) => [`Lang${i}`, 1000 - i * 100]),
    );
    api.listLanguages.mockResolvedValue({ data: many });

    const breakdown = await getLanguageBreakdown("octocat", [makeRepo()]);
    expect(breakdown).toHaveLength(LANGUAGE_TOP_N + 1);
    expect(breakdown.at(-1)).toMatchObject({ language: "Other", bytes: 400 + 300 + 200 });
    expect(breakdown.reduce((sum, l) => sum + l.percent, 0)).toBeCloseTo(100);
  });

  it("adds no 'Other' bucket when everything fits", async () => {
    api.listLanguages.mockResolvedValue({ data: { TypeScript: 10, CSS: 5 } });
    const breakdown = await getLanguageBreakdown("octocat", [makeRepo()]);
    expect(breakdown.map((l) => l.language)).toEqual(["TypeScript", "CSS"]);
  });

  it("carries on when one repo's languages cannot be read", async () => {
    api.listLanguages
      .mockRejectedValueOnce(httpError(500))
      .mockResolvedValueOnce({ data: { Python: 50 } });
    expect(await getLanguageBreakdown("octocat", twoRepos)).toEqual([
      { language: "Python", bytes: 50, percent: 100 },
    ]);
  });

  it("returns nothing when no repo reports any languages", async () => {
    api.listLanguages.mockResolvedValue({ data: {} });
    expect(await getLanguageBreakdown("octocat", twoRepos)).toEqual([]);
  });

  it("refuses to show partial data when the rate limit was hit", async () => {
    api.listLanguages
      .mockResolvedValueOnce({ data: { TypeScript: 100 } })
      .mockRejectedValueOnce(httpError(429));
    await expect(getLanguageBreakdown("octocat", twoRepos)).rejects.toMatchObject({
      status: 429,
    });
  });
});
