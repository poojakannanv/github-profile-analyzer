import { describe, expect, it } from "vitest";
import { validateGithubUsername } from "@/lib/validate";

describe("validateGithubUsername", () => {
  it.each(["octocat", "a", "poojakannanv", "user-name", "A1-b2-C3", "a".repeat(39)])(
    "accepts %s",
    (username) => {
      expect(validateGithubUsername(username)).toEqual({
        valid: true,
        value: username,
      });
    },
  );

  it("trims surrounding whitespace before validating", () => {
    expect(validateGithubUsername("  octocat \n")).toEqual({
      valid: true,
      value: "octocat",
    });
  });

  it.each([
    ["", "Please enter a GitHub username."],
    ["   ", "Please enter a GitHub username."],
    ["a".repeat(40), "GitHub usernames are 39 characters or fewer."],
    ["-octocat", "Username can't start or end with a hyphen."],
    ["octocat-", "Username can't start or end with a hyphen."],
    ["octo--cat", "Username can't contain consecutive hyphens."],
    ["octo cat", "Only letters, numbers and hyphens are allowed."],
    ["octo_cat", "Only letters, numbers and hyphens are allowed."],
    ["octo/cat", "Only letters, numbers and hyphens are allowed."],
    ["octocat?tab=repos", "Only letters, numbers and hyphens are allowed."],
  ])("rejects %j with a specific message", (input, error) => {
    expect(validateGithubUsername(input)).toEqual({ valid: false, error });
  });
});
