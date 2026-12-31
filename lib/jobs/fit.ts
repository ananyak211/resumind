import { coverageScore } from "@/lib/matching/coverage";
import { matchRequirement, type BorderlineJudge, type Embedder, type MatchBullet, type MatchFact } from "@/lib/matching/match";
import { DEFAULT_TERM_MAP, type TermMap } from "@/lib/validator/term-map";
import type { JobFitReport } from "@/lib/types/job";

export interface FitRequirement {
  id: string;
  text: string;
  keywords: string[];
  importance: "must" | "nice";
}

/**
 * M8-2/M8-3: "rank by requirement coverage against the master (same matcher as Module 4), not
 * text similarity alone" - this runs the exact same lib/matching pipeline Module 4 uses for a
 * tailoring session's Requirements tab, then reduces it to the one number and two short lists
 * a recommendation card shows (top 3 Met, one Missing).
 */
export async function computeFitReport(params: {
  requirements: FitRequirement[];
  bullets: MatchBullet[];
  facts: MatchFact[];
  termMap?: TermMap;
  embedder?: Embedder;
  judge?: BorderlineJudge;
  userId: string;
}): Promise<JobFitReport> {
  const { requirements, bullets, facts, termMap = DEFAULT_TERM_MAP, embedder, judge, userId } = params;

  const matches = [];
  for (const requirement of requirements) {
    matches.push(await matchRequirement({ requirement, bullets, facts, termMap, embedder, judge, userId }));
  }

  const importanceOf = (requirementId: string): "must" | "nice" =>
    requirements.find((r) => r.id === requirementId)?.importance ?? "nice";
  const fitScore = coverageScore(matches, importanceOf);

  const topMet = matches
    .filter((m) => m.status === "met" && m.evidence_bullet_ids.length > 0)
    .map((m) => {
      const requirement = requirements.find((r) => r.id === m.requirement_id);
      const evidenceBullet = bullets.find((b) => b.id === m.evidence_bullet_ids[0]);
      if (!requirement || !evidenceBullet) return null;
      return { requirement: requirement.text, evidence: evidenceBullet.text };
    })
    .filter((m): m is { requirement: string; evidence: string } => m !== null)
    .slice(0, 3);

  const firstMissing = matches.find((m) => m.status === "missing");
  const topMissing = firstMissing ? (requirements.find((r) => r.id === firstMissing.requirement_id)?.text ?? null) : null;

  return { fit_score: fitScore, top_met: topMet, top_missing: topMissing };
}
