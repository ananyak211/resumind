import { describe, expect, it } from "vitest";

import { scoreFromIssues } from "@/lib/analysis/score";

describe("scoreFromIssues", () => {
  it("is 100 with no active issues", () => {
    expect(scoreFromIssues([])).toBe(100);
  });

  it("deducts by severity (M3-2: critical 5, important 4, minor 2)", () => {
    expect(scoreFromIssues([{ severity: "critical" }])).toBe(95);
    expect(scoreFromIssues([{ severity: "important" }])).toBe(96);
    expect(scoreFromIssues([{ severity: "minor" }])).toBe(98);
  });

  it("sums multiple issues", () => {
    expect(scoreFromIssues([{ severity: "important" }, { severity: "important" }])).toBe(92);
  });

  it("never goes below 0", () => {
    const manyIssues = Array.from({ length: 30 }, () => ({ severity: "critical" as const }));
    expect(scoreFromIssues(manyIssues)).toBe(0);
  });
});
