import type { RequirementMatch } from "@/lib/types/matching";

export interface SuggestionTarget {
  bulletId: string;
  requirementIds: string[];
}

/**
 * PRD 7.6/18/M4-9/M4-13/M4-14: decides what each matched requirement becomes.
 * - Met: nothing (§18 "Keyword already present: Mark Met; no suggestion").
 * - Partial with evidence: a rewrite suggestion targeting its evidence bullet.
 * - Missing, or Partial with no evidence bullet (shouldn't happen, but matches §7.4's wording
 *   which covers both): a clarifying question (M4-19).
 *
 * Two requirements landing on the same bullet (§18) become one target with both requirement
 * ids, so M4-13's "at most one open suggestion per bullet" holds by construction rather than
 * needing runtime policing. Targets are capped at 12 (M4-14), ordered by importance (must
 * before nice) - the cap is applied here, before any LLM call, to avoid paying for rewrites
 * that would be thrown away anyway.
 */
export function routeRequirements(
  matches: RequirementMatch[],
  importanceOf: (requirementId: string) => "must" | "nice",
): { suggestionTargets: SuggestionTarget[]; clarifyingRequirementIds: string[] } {
  const byBullet = new Map<string, Set<string>>();
  const clarifyingRequirementIds: string[] = [];

  const ranked = [...matches].sort((a, b) => {
    const weight = (m: RequirementMatch) => (importanceOf(m.requirement_id) === "must" ? 2 : 1);
    return weight(b) - weight(a);
  });

  for (const match of ranked) {
    if (match.status === "met") continue;
    if (match.status === "missing" || match.evidence_bullet_ids.length === 0) {
      clarifyingRequirementIds.push(match.requirement_id);
      continue;
    }
    const bulletId = match.evidence_bullet_ids[0];
    const existing = byBullet.get(bulletId);
    if (existing) existing.add(match.requirement_id);
    else byBullet.set(bulletId, new Set([match.requirement_id]));
  }

  const suggestionTargets = [...byBullet.entries()]
    .map(([bulletId, requirementIds]) => ({ bulletId, requirementIds: [...requirementIds] }))
    .slice(0, 12); // M4-14

  return { suggestionTargets, clarifyingRequirementIds };
}
