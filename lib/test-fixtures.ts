import type { GithubProfile, GithubRepo } from "@/types/github";

/**
 * Builders for test data. Each returns a valid object with unremarkable
 * defaults, so a test only spells out the fields it is actually about.
 */

/** Fixed "today" so date-dependent logic is deterministic. */
export const NOW = new Date("2026-06-15T12:00:00Z");

export function makeProfile(overrides: Partial<GithubProfile> = {}): GithubProfile {
  return {
    login: "octocat",
    name: "Octo Cat",
    avatarUrl: "https://example.com/avatar.png",
    bio: null,
    followers: 0,
    following: 0,
    publicRepos: 1,
    location: "London, United Kingdom",
    blog: null,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

export function makeRepo(overrides: Partial<GithubRepo> = {}): GithubRepo {
  return {
    name: "example-repo",
    description: null,
    url: "https://github.com/octocat/example-repo",
    stars: 0,
    forks: 0,
    language: null,
    topics: [],
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

/** An account created `years` before NOW. */
export function createdYearsAgo(years: number): string {
  const d = new Date(NOW);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString();
}
