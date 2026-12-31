import { describe, expect, it } from "vitest";

import { coverageScore } from "@/lib/matching/coverage";
import type { RequirementMatch } from "@/lib/types/matching";

function match(requirement_id: string, status: RequirementMatch["status"]): RequirementMatch {
  return { requirement_id, status, evidence_bullet_ids: [], matched_via: "keyword" };
}

describe("coverageScore", () => {
  it("is 100 when every requirement is met", () => {
    const matches = [match("r1", "met"), match("r2", "met")];
    expect(coverageScore(matches, () => "must")).toBe(100);
  });

  it("is 0 when every requirement is missing", () => {
    const matches = [match("r1", "missing")];
    expect(coverageScore(matches, () => "nice")).toBe(0);
  });

  it("weighs must (2) over nice (1) and partial as half credit (M4-8)", () => {
    // r1 must, met (earns 2); r2 nice, partial (earns 0.5). possible = 2 + 1 = 3. earned = 2.5.
    const matches = [match("r1", "met"), match("r2", "partial")];
    const importance = (id: string) => (id === "r1" ? ("must" as const) : ("nice" as const));
    expect(coverageScore(matches, importance)).toBe(Math.round((2.5 / 3) * 100));
  });

  it("returns 0 for an empty requirement list rather than dividing by zero", () => {
    expect(coverageScore([], () => "must")).toBe(0);
  });
});
