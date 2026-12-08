import { describe, expect, it } from "vitest";
import { mentionsKeyword } from "@/lib/keywords";

describe("mentionsKeyword", () => {
  it.each([
    ["an ai assistant", "ai"],
    ["AI assistant", "ai"],
    ["built with ML.", "ml"],
    ["(rag) pipeline", "rag"],
    ["uses openai/anthropic", "anthropic"],
    ["ai", "ai"],
  ])("finds the keyword as its own word in %j", (text, keyword) => {
    expect(mentionsKeyword(text, keyword)).toBe(true);
  });

  it.each([
    ["html email templates", "ml"],
    ["html email templates", "ai"],
    ["things i maintain", "ai"],
    ["file storage", "rag"],
    ["a dashboard", "card"],
    ["gpt4all", "gpt4"],
    ["k8s2", "k8s"],
  ])("does not find the keyword inside another word in %j", (text, keyword) => {
    expect(mentionsKeyword(text, keyword)).toBe(false);
  });

  it("accepts a plural", () => {
    expect(mentionsKeyword("experiments with llms", "llm")).toBe(true);
    expect(mentionsKeyword("two small games", "game")).toBe(true);
  });

  it("lets a hyphenated keyword match the spaced spelling, and the reverse stays strict", () => {
    expect(mentionsKeyword("a machine learning course", "machine-learning")).toBe(true);
    expect(mentionsKeyword("a machine-learning course", "machine-learning")).toBe(true);
    expect(mentionsKeyword("machinelearning", "machine-learning")).toBe(false);
  });

  it("treats punctuation in a keyword literally", () => {
    expect(mentionsKeyword("written in c++ and asp.net", "c++")).toBe(true);
    expect(mentionsKeyword("written in asp.net", "asp.net")).toBe(true);
    expect(mentionsKeyword("aspxnet", "asp.net")).toBe(false);
  });

  it("never matches an empty keyword", () => {
    expect(mentionsKeyword("anything", "")).toBe(false);
  });
});
