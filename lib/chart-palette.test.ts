import { describe, expect, it } from "vitest";
import { seriesColour } from "@/lib/chart-palette";
import { cn, formatBytes } from "@/lib/utils";

describe("seriesColour", () => {
  it("gives the first six ranks six different colours", () => {
    const colours = [0, 1, 2, 3, 4, 5].map((rank) => seriesColour("Lang", rank));
    expect(new Set(colours).size).toBe(6);
    expect(colours[0]).toBe("var(--viz-1)");
    expect(colours[5]).toBe("var(--viz-6)");
  });

  it("assigns by rank, not by language name", () => {
    expect(seriesColour("TypeScript", 0)).toBe(seriesColour("Python", 0));
  });

  it("always gives 'Other' the neutral colour, wherever it ranks", () => {
    expect(seriesColour("Other", 0)).toBe("var(--viz-other)");
    expect(seriesColour("Other", 6)).toBe("var(--viz-other)");
  });

  it("folds a seventh series to neutral instead of reusing a colour", () => {
    expect(seriesColour("Lang", 6)).toBe("var(--viz-other)");
    expect(seriesColour("Lang", 20)).toBe("var(--viz-other)");
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [852, "852 B"],
    [1024, "1.0 KB"],
    [430_899, "420.8 KB"],
    [1_048_576, "1.0 MB"],
    [5_767_168, "5.5 MB"],
  ])("formats %i as %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("cn", () => {
  it("joins classes and drops falsy values", () => {
    expect(cn("a", false && "b", undefined, "c")).toBe("a c");
  });

  it("lets a later Tailwind class override an earlier conflicting one", () => {
    expect(cn("p-2 text-sm", "p-4")).toBe("text-sm p-4");
  });
});
