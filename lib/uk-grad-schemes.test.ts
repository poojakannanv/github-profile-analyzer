import { describe, expect, it } from "vitest";
import {
  UK_GRAD_SCHEMES,
  matchGradSchemes,
  monthName,
  normaliseGradSignal,
  windowState,
  type UkGradScheme,
} from "@/lib/uk-grad-schemes";

function scheme(open: number, close: number): UkGradScheme {
  return {
    name: "Test Graduate Programme",
    employer: "Test Co",
    sector: UK_GRAD_SCHEMES[0].sector,
    city: "London",
    summary: "A test scheme",
    windowOpenMonth: open,
    windowCloseMonth: close,
    sponsorsVisa: true,
    applyUrl: "https://example.com/apply",
    techStack: ["typescript"],
  };
}

/** The 15th of a month (1 = Jan), so timezones cannot shift the month. */
function inMonth(month: number): Date {
  return new Date(2026, month - 1, 15);
}

describe("windowState", () => {
  describe("a window inside one year (Mar to May)", () => {
    const s = scheme(3, 5);

    it("is closed before it opens, with the wait in months", () => {
      expect(windowState(s, inMonth(1))).toEqual({ kind: "closed", opensInMonths: 2 });
    });

    it("is open with months remaining", () => {
      expect(windowState(s, inMonth(3))).toEqual({ kind: "open", closesInMonths: 2 });
      expect(windowState(s, inMonth(4))).toEqual({ kind: "open", closesInMonths: 1 });
    });

    it("is 'closing' in its final month", () => {
      expect(windowState(s, inMonth(5))).toEqual({ kind: "closing", closesInMonths: 0 });
    });

    it("after closing, counts forward to next year's opening", () => {
      expect(windowState(s, inMonth(6))).toEqual({ kind: "closed", opensInMonths: 9 });
      expect(windowState(s, inMonth(12))).toEqual({ kind: "closed", opensInMonths: 3 });
    });
  });

  describe("a window that crosses the year boundary (Sep to Jan)", () => {
    const s = scheme(9, 1);

    it("is open in the autumn, counting months across December", () => {
      expect(windowState(s, inMonth(9))).toEqual({ kind: "open", closesInMonths: 4 });
      expect(windowState(s, inMonth(12))).toEqual({ kind: "open", closesInMonths: 1 });
    });

    it("is 'closing' in January", () => {
      expect(windowState(s, inMonth(1))).toEqual({ kind: "closing", closesInMonths: 0 });
    });

    it("is closed from February until September", () => {
      expect(windowState(s, inMonth(2))).toEqual({ kind: "closed", opensInMonths: 7 });
      expect(windowState(s, inMonth(8))).toEqual({ kind: "closed", opensInMonths: 1 });
    });
  });

  it("handles a one-month window", () => {
    const s = scheme(10, 10);
    expect(windowState(s, inMonth(10))).toEqual({ kind: "closing", closesInMonths: 0 });
    expect(windowState(s, inMonth(11))).toEqual({ kind: "closed", opensInMonths: 11 });
  });
});

describe("matchGradSchemes", () => {
  it("returns nothing when the user has no matching signals", () => {
    expect(matchGradSchemes([], [], 6, inMonth(6))).toEqual([]);
    expect(matchGradSchemes(["Brainfuck"], ["knitting"], 6, inMonth(6))).toEqual([]);
  });

  it("returns only schemes that share tech with the user, capped at the limit", () => {
    const results = matchGradSchemes(["TypeScript", "Python"], ["react", "aws"], 3, inMonth(10));
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(3);
    for (const r of results) {
      expect(r.score).toBeGreaterThan(0);
      expect(r.matches.length).toBeGreaterThan(0);
    }
  });

  it("attaches each scheme's window state for the given date", () => {
    const date = inMonth(10);
    for (const r of matchGradSchemes(["TypeScript", "Python", "Java"], [], 20, date)) {
      expect(r.state).toEqual(windowState(r, date));
    }
  });

  it("matches topics as well as languages", () => {
    const byTopicOnly = matchGradSchemes([], ["python"], 20, inMonth(6));
    const byLanguageOnly = matchGradSchemes(["Python"], [], 20, inMonth(6));
    expect(byTopicOnly.map((s) => s.name).sort()).toEqual(
      byLanguageOnly.map((s) => s.name).sort(),
    );
  });
});

describe("helpers", () => {
  it("normalises C# and C++ to their keys", () => {
    expect(normaliseGradSignal(" C# ")).toBe("csharp");
    expect(normaliseGradSignal("C++")).toBe("cpp");
    expect(normaliseGradSignal("TypeScript")).toBe("typescript");
  });

  it("names months, clamping out-of-range input", () => {
    expect(monthName(1)).toBe("Jan");
    expect(monthName(12)).toBe("Dec");
    expect(monthName(0)).toBe("Jan");
    expect(monthName(13)).toBe("Dec");
  });
});

describe("UK_GRAD_SCHEMES data", () => {
  it("uses valid month numbers and a non-empty tech stack everywhere", () => {
    for (const s of UK_GRAD_SCHEMES) {
      expect(s.windowOpenMonth).toBeGreaterThanOrEqual(1);
      expect(s.windowOpenMonth).toBeLessThanOrEqual(12);
      expect(s.windowCloseMonth).toBeGreaterThanOrEqual(1);
      expect(s.windowCloseMonth).toBeLessThanOrEqual(12);
      expect(s.techStack.length).toBeGreaterThan(0);
      expect(s.applyUrl).toMatch(/^https:\/\//);
    }
  });
});
