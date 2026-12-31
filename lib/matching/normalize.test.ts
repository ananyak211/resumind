import { describe, expect, it } from "vitest";

import { keywordPresent, matchedKeywords } from "@/lib/matching/normalize";

describe("keywordPresent", () => {
  it("matches an exact phrase regardless of case", () => {
    expect(keywordPresent("A/B testing", "Ran A/B Testing on checkout")).toBe(true);
  });

  it("matches a simple plural/singular variant", () => {
    expect(keywordPresent("experiment", "Ran 14 experiments on checkout")).toBe(true);
  });

  it("matches through the term map's synonym list (PRD M4-7)", () => {
    expect(keywordPresent("A/B experiments", "Ran 14 A/B tests on checkout")).toBe(true);
    expect(keywordPresent("user research", "Conducted customer interviews with 10 users")).toBe(true);
  });

  it("returns false when nothing in the resume matches", () => {
    expect(keywordPresent("Kubernetes", "Ran 14 A/B tests on checkout")).toBe(false);
  });
});

describe("matchedKeywords", () => {
  it("returns only the keywords that are actually present (M4-9)", () => {
    const resume = "Ran 14 A/B tests on checkout; wrote Python scripts.";
    expect(matchedKeywords(["A/B experiments", "Kubernetes", "Python"], resume)).toEqual(["A/B experiments", "Python"]);
  });
});
