import { describe, expect, it } from "vitest";
import {
  LINKEDIN_ABOUT_MAX,
  LINKEDIN_HEADLINE_MAX,
  buildLinkedInSummary,
  type LinkedInSummaryInput,
} from "@/lib/linkedin-summary";
import { scoreIndustries } from "@/lib/uk-industries";
import { estimateSalary } from "@/lib/uk-salary";
import { matchSkills } from "@/lib/uk-skills";
import { NOW, createdYearsAgo, makeProfile, makeRepo } from "@/lib/test-fixtures";
import type { GithubProfile, GithubRepo } from "@/types/github";

/** Build the input the same way the page does: from the other analysers. */
function inputFor(
  profile: GithubProfile,
  topRepos: GithubRepo[],
  topLanguages: string[],
): LinkedInSummaryInput {
  return {
    profile,
    topRepos,
    topLanguages,
    industry: scoreIndustries(topRepos),
    skills: matchSkills(topLanguages, topRepos.flatMap((r) => r.topics)),
    salary: estimateSalary(profile, topRepos, NOW),
  };
}

const profile = makeProfile({
  name: "Ada Lovelace",
  login: "ada",
  createdAt: createdYearsAgo(4),
  publicRepos: 18,
});

const repos = [
  makeRepo({
    name: "ledger-api",
    description: "Double-entry ledger service for a payments platform",
    topics: ["fintech", "payments", "typescript"],
    language: "TypeScript",
    stars: 12,
  }),
  makeRepo({
    name: "ui-kit",
    description: "React component library with accessible primitives",
    topics: ["react", "typescript"],
    language: "TypeScript",
    stars: 4,
  }),
];

describe("buildLinkedInSummary", () => {
  it("returns the empty state when there is nothing to write about", () => {
    const summary = buildLinkedInSummary(inputFor(makeProfile(), [], []));
    expect(summary).toMatchObject({
      empty: true,
      headline: "",
      about: "",
      headlineLength: 0,
      aboutLength: 0,
    });
  });

  it("produces a headline and About from a normal profile", () => {
    const summary = buildLinkedInSummary(inputFor(profile, repos, ["TypeScript", "Python"]));
    expect(summary.empty).toBe(false);
    expect(summary.headline.length).toBeGreaterThan(0);
    expect(summary.about.length).toBeGreaterThan(0);
  });

  it("writes about the person and their actual work", () => {
    const summary = buildLinkedInSummary(inputFor(profile, repos, ["TypeScript", "Python"]));
    expect(summary.headline).toContain("TypeScript");
    expect(summary.about).toContain("Ada Lovelace");
    expect(summary.about).toContain("ledger-api");
  });

  it("falls back to the @handle when the profile has no display name", () => {
    const anonymous = makeProfile({ name: null, login: "ada" });
    const summary = buildLinkedInSummary(inputFor(anonymous, repos, ["TypeScript"]));
    expect(summary.about).toContain("@ada");
  });

  it("reports lengths and limits that match the text", () => {
    const summary = buildLinkedInSummary(inputFor(profile, repos, ["TypeScript"]));
    expect(summary.headlineLength).toBe(summary.headline.length);
    expect(summary.aboutLength).toBe(summary.about.length);
    expect(summary.headlineMax).toBe(LINKEDIN_HEADLINE_MAX);
    expect(summary.aboutMax).toBe(LINKEDIN_ABOUT_MAX);
  });

  it("never exceeds LinkedIn's limits, however long the inputs are", () => {
    const wordy = Array.from({ length: 12 }, (_, i) =>
      makeRepo({
        name: `repository-with-a-very-long-name-${i}`.repeat(4),
        description: "An extremely detailed description of the project. ".repeat(60),
        topics: ["fintech", "react"],
        stars: 100 - i,
      }),
    );
    const longNames = ["TypeScript".repeat(30), "Python".repeat(30), "Go".repeat(60)];
    const summary = buildLinkedInSummary(inputFor(profile, wordy, longNames));
    expect(summary.headline.length).toBeLessThanOrEqual(LINKEDIN_HEADLINE_MAX);
    expect(summary.about.length).toBeLessThanOrEqual(LINKEDIN_ABOUT_MAX);
  });

  it("is deterministic: same input, same text", () => {
    const a = buildLinkedInSummary(inputFor(profile, repos, ["TypeScript"]));
    const b = buildLinkedInSummary(inputFor(profile, repos, ["TypeScript"]));
    expect(a).toEqual(b);
  });
});
