import { describe, expect, it } from "vitest";
import { UK_INDUSTRIES, scoreIndustries } from "@/lib/uk-industries";
import { makeRepo } from "@/lib/test-fixtures";

function rawFor(result: ReturnType<typeof scoreIndustries>, key: string): number {
  return result.ranked.find((r) => r.key === key)!.raw;
}

describe("scoreIndustries", () => {
  it("is inconclusive with no repos, but still lists every industry", () => {
    const result = scoreIndustries([]);
    expect(result.primary).toBeNull();
    expect(result.secondary).toBeNull();
    expect(result.primaryConfidence).toBe("Inconclusive");
    expect(result.ranked).toHaveLength(UK_INDUSTRIES.length);
    expect(result.ranked.every((r) => r.affinity === 0)).toBe(true);
  });

  it("is inconclusive when repos carry no signal at all", () => {
    const result = scoreIndustries([makeRepo({ description: "Misc notes" })]);
    expect(result.primary).toBeNull();
    expect(result.primaryConfidence).toBe("Inconclusive");
  });

  it("picks the industry the topics point to, normalised to 100", () => {
    const result = scoreIndustries([
      makeRepo({ name: "pay", topics: ["fintech", "payments", "banking"] }),
    ]);
    expect(result.primary?.key).toBe("fintech");
    expect(result.primary?.affinity).toBe(100);
    expect(result.ranked[0]).toBe(result.primary);
  });

  it("ranks every industry in descending order of score", () => {
    const result = scoreIndustries([
      makeRepo({ topics: ["fintech", "payments"], language: "Kotlin" }),
      makeRepo({ topics: ["kubernetes"], language: "Go" }),
    ]);
    const raws = result.ranked.map((r) => r.raw);
    expect(raws).toEqual([...raws].sort((a, b) => b - a));
    for (const r of result.ranked) {
      expect(r.affinity).toBeGreaterThanOrEqual(0);
      expect(r.affinity).toBeLessThanOrEqual(100);
    }
  });

  it("weights a topic above a description mention of the same keyword", () => {
    const viaTopic = scoreIndustries([makeRepo({ topics: ["fintech"] })]);
    const viaDescription = scoreIndustries([makeRepo({ description: "a fintech app" })]);
    expect(rawFor(viaTopic, "fintech")).toBeGreaterThan(rawFor(viaDescription, "fintech"));
  });

  it("lets stars and forks amplify a repo without being required", () => {
    const unstarred = scoreIndustries([makeRepo({ topics: ["fintech"] })]);
    const starred = scoreIndustries([makeRepo({ topics: ["fintech"], stars: 500, forks: 40 })]);
    expect(rawFor(unstarred, "fintech")).toBeGreaterThan(0);
    expect(rawFor(starred, "fintech")).toBeGreaterThan(rawFor(unstarred, "fintech"));
  });

  it("explains the score: names the repos and what matched", () => {
    const result = scoreIndustries([
      makeRepo({ name: "ledger-api", topics: ["fintech"], stars: 3 }),
      makeRepo({ name: "todo-app" }),
    ]);
    expect(result.primary?.topRepos).toHaveLength(1);
    expect(result.primary?.topRepos[0]).toMatchObject({
      name: "ledger-api",
      stars: 3,
      matchedOn: ["fintech"],
    });
  });

  it("keeps at most three contributing repos per industry, strongest first", () => {
    const repos = [1, 50, 5, 500, 0].map((stars, i) =>
      makeRepo({ name: `fin-${i}`, topics: ["fintech"], stars }),
    );
    const top = scoreIndustries(repos).primary!.topRepos;
    expect(top.map((r) => r.name)).toEqual(["fin-3", "fin-1", "fin-2"]);
  });

  it("reports a secondary specialism only when one has signal", () => {
    const single = scoreIndustries([makeRepo({ topics: ["fintech"] })]);
    expect(single.secondary).toBeNull();

    const two = scoreIndustries([
      makeRepo({ topics: ["fintech", "payments", "banking"] }),
      makeRepo({ topics: ["kubernetes"] }),
    ]);
    expect(two.primary?.key).toBe("fintech");
    expect(two.secondary?.key).toBe("devops");
  });

  it("does not read keywords out of the middle of unrelated words", () => {
    // "html" contains "ml"; "email" and "maintain" contain "ai".
    const result = scoreIndustries([
      makeRepo({ description: "HTML email templates I maintain" }),
    ]);
    expect(rawFor(result, "ai")).toBe(0);
  });

  it("still matches a keyword standing as its own word in a description", () => {
    const result = scoreIndustries([makeRepo({ description: "An AI assistant" })]);
    expect(rawFor(result, "ai")).toBeGreaterThan(0);
  });
});

describe("UK_INDUSTRIES data", () => {
  it("has unique keys and lowercase keywords and languages", () => {
    const keys = UK_INDUSTRIES.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const def of UK_INDUSTRIES) {
      for (const word of [...def.keywords, ...def.languages]) {
        expect(word).toBe(word.toLowerCase().trim());
      }
    }
  });
});
