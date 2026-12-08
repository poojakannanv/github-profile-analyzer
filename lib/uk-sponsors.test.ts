import { describe, expect, it } from "vitest";
import {
  UK_SPONSORS,
  matchSponsors,
  normaliseLanguage,
  scoreSponsor,
  type UkSponsor,
} from "@/lib/uk-sponsors";

function sponsor(languages: string[]): UkSponsor {
  return {
    name: "Test Co",
    tagline: "A test sponsor",
    city: "London",
    sector: "Fintech",
    careersUrl: "https://example.com/careers",
    languages,
  };
}

describe("normaliseLanguage", () => {
  it.each([
    ["TypeScript", "typescript"],
    ["  Go ", "go"],
    ["C#", "csharp"],
    ["csharp", "csharp"],
    ["C++", "cpp"],
    ["Objective-C", "objectivec"],
    ["F#", "fsharp"],
  ])("maps %j to %j", (input, expected) => {
    expect(normaliseLanguage(input)).toBe(expected);
  });
});

describe("scoreSponsor", () => {
  it("scores zero when there is no overlap", () => {
    expect(scoreSponsor(sponsor(["go", "kotlin"]), ["Python"])).toEqual({
      score: 0,
      matches: [],
    });
  });

  it("matches case-insensitively and through language aliases", () => {
    const result = scoreSponsor(sponsor(["csharp", "typescript"]), ["C#", "TYPESCRIPT"]);
    expect(result.matches).toEqual(["csharp", "typescript"]);
  });

  it("rewards covering more of a small stack over the same hits in a big one", () => {
    const user = ["TypeScript", "Python"];
    const focused = scoreSponsor(sponsor(["typescript", "python", "go"]), user);
    const sprawling = scoreSponsor(
      sponsor(["typescript", "python", "go", "java", "kotlin", "scala"]),
      user,
    );
    expect(focused.matches).toHaveLength(2);
    expect(sprawling.matches).toHaveLength(2);
    expect(focused.score).toBeGreaterThan(sprawling.score);
  });

  it("scores more matches higher than fewer", () => {
    const s = sponsor(["typescript", "python", "go"]);
    expect(scoreSponsor(s, ["TypeScript", "Python"]).score).toBeGreaterThan(
      scoreSponsor(s, ["TypeScript"]).score,
    );
  });
});

describe("matchSponsors", () => {
  it("returns nothing for a stack no sponsor uses", () => {
    expect(matchSponsors(["Brainfuck"])).toEqual([]);
    expect(matchSponsors([])).toEqual([]);
  });

  it("returns only real matches, best first, capped at the limit", () => {
    const results = matchSponsors(["TypeScript", "Python"], 4);
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(4);
    for (const r of results) {
      expect(r.score).toBeGreaterThan(0);
      expect(r.matches.length).toBeGreaterThan(0);
    }
    const scores = results.map((r) => r.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});

describe("UK_SPONSORS data", () => {
  it("has unique names", () => {
    const names = UK_SPONSORS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("stores every language already normalised, or it could never match", () => {
    for (const s of UK_SPONSORS) {
      expect(s.languages.length).toBeGreaterThan(0);
      for (const lang of s.languages) {
        expect(normaliseLanguage(lang)).toBe(lang);
      }
    }
  });

  it("links every sponsor to an https careers page", () => {
    for (const s of UK_SPONSORS) {
      expect(s.careersUrl).toMatch(/^https:\/\//);
    }
  });
});
