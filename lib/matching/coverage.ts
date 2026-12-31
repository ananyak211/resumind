import type { RequirementMatch } from "@/lib/types/matching";

const WEIGHT: Record<"met" | "partial" | "missing", number> = { met: 1, partial: 0.5, missing: 0 };

/** M4-8: coverage score = weighted share of requirements met (must = 2, nice = 1, partial =
 * half weight). `importanceOf` looks up each match's weight by its requirement id. */
export function coverageScore(
  matches: RequirementMatch[],
  importanceOf: (requirementId: string) => "must" | "nice",
): number {
  if (matches.length === 0) return 0;

  let earned = 0;
  let possible = 0;
  for (const match of matches) {
    const weight = importanceOf(match.requirement_id) === "must" ? 2 : 1;
    possible += weight;
    earned += weight * WEIGHT[match.status];
  }

  return possible === 0 ? 0 : Math.round((earned / possible) * 100);
}
