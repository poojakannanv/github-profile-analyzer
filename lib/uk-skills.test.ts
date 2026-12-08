import { describe, expect, it } from "vitest";
import { UK_SKILLS, matchSkills } from "@/lib/uk-skills";

function skill(result: ReturnType<typeof matchSkills>, name: string) {
  const found = result.categories.flatMap((c) => c.skills).find((s) => s.name === name);
  if (!found) throw new Error(`No skill named ${name} in the matrix`);
  return found;
}

describe("matchSkills", () => {
  it("reports nothing held for an empty profile", () => {
    const result = matchSkills([], []);
    expect(result.totalHave).toBe(0);
    expect(result.percent).toBe(0);
    expect(result.total).toBe(UK_SKILLS.length);
  });

  it("always returns the five categories in display order", () => {
    expect(matchSkills([], []).categories.map((c) => c.category)).toEqual([
      "Frontend",
      "Backend",
      "DevOps",
      "Data/AI",
      "Mobile",
    ]);
  });

  it("matches languages and topics, case-insensitively", () => {
    const result = matchSkills(["TypeScript"], ["React", "docker"]);
    expect(skill(result, "TypeScript").have).toBe(true);
    expect(skill(result, "React").have).toBe(true);
    expect(skill(result, "Docker").have).toBe(true);
    expect(skill(result, "Kubernetes").have).toBe(false);
  });

  it("treats 'react.js' and 'react' as the same signal", () => {
    expect(skill(matchSkills([], ["react.js"]), "React").have).toBe(true);
    expect(skill(matchSkills([], ["reactjs"]), "React").have).toBe(true);
  });

  it("records which signal produced a match", () => {
    expect(skill(matchSkills(["TypeScript"], []), "TypeScript").matchedOn).toEqual([
      "typescript",
    ]);
    expect(skill(matchSkills([], []), "TypeScript").matchedOn).toEqual([]);
  });

  it("keeps the totals consistent with the per-category counts", () => {
    const result = matchSkills(["TypeScript", "Python"], ["react", "docker", "aws", "sql"]);
    const have = result.categories.reduce((sum, c) => sum + c.haveCount, 0);
    const total = result.categories.reduce((sum, c) => sum + c.totalCount, 0);
    expect(have).toBe(result.totalHave);
    expect(total).toBe(result.total);
    expect(result.percent).toBe(Math.round((have / total) * 100));
    for (const c of result.categories) {
      expect(c.haveCount).toBe(c.skills.filter((s) => s.have).length);
    }
  });

  it("does not count the same skill twice when several signals hit", () => {
    const once = matchSkills(["TypeScript"], []);
    const twice = matchSkills(["TypeScript"], ["typescript", "ts"]);
    expect(twice.totalHave).toBe(once.totalHave);
  });
});

describe("UK_SKILLS data", () => {
  it("has unique skill names, each with at least one signal and a hint", () => {
    const names = UK_SKILLS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const s of UK_SKILLS) {
      expect(s.signals.length).toBeGreaterThan(0);
      expect(s.hint.length).toBeGreaterThan(0);
    }
  });
});
