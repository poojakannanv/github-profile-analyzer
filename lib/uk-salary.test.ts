import { describe, expect, it } from "vitest";
import {
  REST_OF_UK_ADJUSTMENT,
  SALARY_BANDS,
  estimateSalary,
  formatGbpK,
  formatGbpRange,
} from "@/lib/uk-salary";
import { NOW, createdYearsAgo, makeProfile, makeRepo } from "@/lib/test-fixtures";

const roundTo500 = (n: number) => Math.round(n / 500) * 500;

describe("estimateSalary: tier", () => {
  it("puts a brand-new account with one empty repo in Graduate", () => {
    const estimate = estimateSalary(makeProfile(), [makeRepo()], NOW);
    expect(estimate.tier.tier).toBe("Graduate");
  });

  it("moves up the ladder as years and activity grow", () => {
    const tiers = [0, 3, 6, 9, 14].map((years) => {
      const profile = makeProfile({
        createdAt: createdYearsAgo(years),
        publicRepos: 5 + years * 3,
        followers: years * 10,
      });
      const repos = [makeRepo({ stars: years * 5 })];
      return estimateSalary(profile, repos, NOW).tier.ladder;
    });
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    expect(tiers[0]).toBe(0);
    expect(tiers[tiers.length - 1]).toBe(4);
  });

  it("does not let one viral repo turn a one-year account into Staff", () => {
    const profile = makeProfile({ createdAt: createdYearsAgo(1), publicRepos: 3 });
    const estimate = estimateSalary(profile, [makeRepo({ stars: 50_000 })], NOW);
    expect(estimate.tier.tier).not.toBe("Staff");
  });

  it("is not sunk by an empty repo list", () => {
    const estimate = estimateSalary(makeProfile({ publicRepos: 0 }), [], NOW);
    expect(estimate.tier.tier).toBe("Graduate");
    expect(estimate.sectorBoost).toEqual({ kind: "none" });
  });
});

describe("estimateSalary: bands", () => {
  it("uses the tier's London band unchanged when there is no sector boost", () => {
    const estimate = estimateSalary(makeProfile(), [makeRepo()], NOW);
    expect(estimate.londonMin).toBe(estimate.tier.londonMin);
    expect(estimate.londonMax).toBe(estimate.tier.londonMax);
  });

  it("prices the rest of the UK 15% below London, rounded to the nearest 500", () => {
    const estimate = estimateSalary(makeProfile(), [makeRepo()], NOW);
    expect(REST_OF_UK_ADJUSTMENT).toBe(0.85);
    expect(estimate.restOfUkMin).toBe(roundTo500(estimate.londonMin * 0.85));
    expect(estimate.restOfUkMax).toBe(roundTo500(estimate.londonMax * 0.85));
    expect(estimate.restOfUkMax).toBeLessThan(estimate.londonMax);
  });

  it("returns all five bands, in ladder order, for the UI", () => {
    const estimate = estimateSalary(makeProfile(), [], NOW);
    expect(estimate.allBands).toBe(SALARY_BANDS);
    expect(SALARY_BANDS.map((b) => b.ladder)).toEqual([0, 1, 2, 3, 4]);
  });

  it("has bands that meet end to end with no gaps or overlaps", () => {
    for (let i = 1; i < SALARY_BANDS.length; i++) {
      expect(SALARY_BANDS[i].londonMin).toBe(SALARY_BANDS[i - 1].londonMax);
    }
  });
});

describe("estimateSalary: sector boost", () => {
  it("applies the fintech uplift from repo topics", () => {
    const repos = [makeRepo({ topics: ["fintech", "payments"] })];
    const estimate = estimateSalary(makeProfile(), repos, NOW);
    expect(estimate.sectorBoost).toMatchObject({ kind: "fintech", uplift: 0.12 });
    expect(estimate.londonMin).toBe(roundTo500(estimate.tier.londonMin * 1.12));
    expect(estimate.londonMax).toBe(roundTo500(estimate.tier.londonMax * 1.12));
  });

  it("detects a sector from descriptions when topics are missing", () => {
    const repos = [
      makeRepo({ description: "Kubernetes operator for our platform" }),
      makeRepo({ description: "Terraform modules" }),
    ];
    expect(estimateSalary(makeProfile(), repos, NOW).sectorBoost.kind).toBe("infra");
  });

  it("needs more than a single passing mention", () => {
    const repos = [makeRepo({ description: "Notes from a fintech meetup" })];
    expect(estimateSalary(makeProfile(), repos, NOW).sectorBoost.kind).toBe("none");
  });

  it("picks the strongest sector when several are present", () => {
    const repos = [
      makeRepo({ topics: ["llm", "rag", "openai"] }),
      makeRepo({ topics: ["game"] }),
    ];
    expect(estimateSalary(makeProfile(), repos, NOW).sectorBoost.kind).toBe("ai");
  });

  it("does not read keywords out of the middle of unrelated words", () => {
    // "html" contains "ml", "email" and "maintain" contain "ai",
    // "storage" contains "rag". None of this is an AI project.
    const repos = [
      makeRepo({ description: "HTML email templates I maintain" }),
      makeRepo({ description: "Simple file storage for a blog domain" }),
    ];
    expect(estimateSalary(makeProfile(), repos, NOW).sectorBoost).toEqual({ kind: "none" });
  });

  it("still matches a keyword that stands as its own word, including plurals", () => {
    const repos = [
      makeRepo({ description: "An AI assistant built on LLMs" }),
      makeRepo({ description: "ML experiments" }),
    ];
    expect(estimateSalary(makeProfile(), repos, NOW).sectorBoost.kind).toBe("ai");
  });
});

describe("formatting", () => {
  it("formats whole and fractional thousands", () => {
    expect(formatGbpK(42_000)).toBe("£42k");
    expect(formatGbpK(130_000)).toBe("£130k");
    expect(formatGbpK(97_500)).toBe("£97.5k");
  });

  it("formats a range with an en dash", () => {
    expect(formatGbpRange(58_000, 85_000)).toBe("£58k – £85k");
  });
});
