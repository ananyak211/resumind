import { describe, expect, it } from "vitest";

import { routeRequirements } from "@/lib/tailoring/route";
import type { RequirementMatch } from "@/lib/types/matching";

function match(requirement_id: string, status: RequirementMatch["status"], evidence_bullet_ids: string[] = []): RequirementMatch {
  return { requirement_id, status, evidence_bullet_ids, matched_via: "keyword" };
}

const importanceOf = (id: string) => (id.startsWith("must") ? ("must" as const) : ("nice" as const));

describe("routeRequirements", () => {
  it("generates nothing for a Met requirement (§18: keyword present -> no suggestion)", () => {
    const { suggestionTargets, clarifyingRequirementIds } = routeRequirements([match("must1", "met", ["b1"])], importanceOf);
    expect(suggestionTargets).toEqual([]);
    expect(clarifyingRequirementIds).toEqual([]);
  });

  it("routes a Partial requirement with evidence to a suggestion target", () => {
    const { suggestionTargets } = routeRequirements([match("must1", "partial", ["b1"])], importanceOf);
    expect(suggestionTargets).toEqual([{ bulletId: "b1", requirementIds: ["must1"] }]);
  });

  it("routes Missing to a clarifying question, not a suggestion", () => {
    const { suggestionTargets, clarifyingRequirementIds } = routeRequirements([match("nice1", "missing")], importanceOf);
    expect(suggestionTargets).toEqual([]);
    expect(clarifyingRequirementIds).toEqual(["nice1"]);
  });

  it("merges two requirements that land on the same bullet into one target (§18, M4-13)", () => {
    const matches = [match("must1", "partial", ["b1"]), match("nice1", "partial", ["b1"])];
    const { suggestionTargets } = routeRequirements(matches, importanceOf);
    expect(suggestionTargets).toHaveLength(1);
    expect(suggestionTargets[0].bulletId).toBe("b1");
    expect(new Set(suggestionTargets[0].requirementIds)).toEqual(new Set(["must1", "nice1"]));
  });

  it("caps suggestion targets at 12 (M4-14)", () => {
    const matches = Array.from({ length: 20 }, (_, i) => match(`must${i}`, "partial", [`b${i}`]));
    const { suggestionTargets } = routeRequirements(matches, importanceOf);
    expect(suggestionTargets).toHaveLength(12);
  });
});
