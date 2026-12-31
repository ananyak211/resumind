import { keywordPresent, matchedKeywords } from "@/lib/matching/normalize";
import { cosineSimilarity } from "@/lib/matching/similarity";
import { DEFAULT_TERM_MAP, type TermMap } from "@/lib/validator/term-map";
import type { FactLike } from "@/lib/validator/types";
import type { RequirementMatch } from "@/lib/types/matching";

export interface MatchBullet {
  id: string;
  text: string;
}

export type MatchFact = FactLike & { id: string; bullet_id: string };

export type Embedder = (texts: string[], userId: string) => Promise<number[][]>;
export type BorderlineJudge = (
  requirementText: string,
  facts: MatchFact[],
  userId: string,
) => Promise<{ verdict: "met" | "partial" | "missing"; fact_ids: string[] }>;

/** Above this cosine similarity the requirement is Met without ever calling the LLM. */
const MET_SIMILARITY = 0.82;
/** Above this (but below MET_SIMILARITY) the requirement is Partial, also without the LLM. */
const PARTIAL_SIMILARITY = 0.72;
/** Below this the requirement is Missing without the LLM - only the genuinely ambiguous band
 * between this and PARTIAL_SIMILARITY pays for a P3 call (PRD 17.1 step 4). */
const LOW_SIMILARITY = 0.55;

/**
 * PRD 17.1 step 4 / M4-6/M4-7/M4-9: normalise + keyword/synonym match first (cheapest, and the
 * only path that can make M4-9's "never Missing if the keyword or an equivalent is present"
 * guarantee exactly); then embedding similarity; the LLM (P3) only for what's still ambiguous
 * after that. `embedder`/`judge` are injected so this is unit-testable without network calls -
 * same pattern as the validator's `EntailmentJudge`.
 */
export async function matchRequirement(params: {
  requirement: { id: string; text: string; keywords: string[] };
  bullets: MatchBullet[];
  facts: MatchFact[];
  termMap?: TermMap;
  embedder?: Embedder;
  judge?: BorderlineJudge;
  userId: string;
}): Promise<RequirementMatch> {
  const { requirement, bullets, facts, termMap = DEFAULT_TERM_MAP, embedder, judge, userId } = params;

  const keywordsToCheck = requirement.keywords.length > 0 ? requirement.keywords : [requirement.text];
  const hit = matchedKeywords(keywordsToCheck, bullets.map((b) => b.text).join("\n"), termMap);
  if (hit.length > 0) {
    const evidence = bullets.filter((b) => hit.some((keyword) => keywordPresent(keyword, b.text, termMap)));
    return {
      requirement_id: requirement.id,
      status: "met",
      evidence_bullet_ids: evidence.map((b) => b.id),
      matched_via: "keyword",
    };
  }

  if (!embedder || bullets.length === 0) {
    return { requirement_id: requirement.id, status: "missing", evidence_bullet_ids: [], matched_via: "keyword" };
  }

  const vectors = await embedder([requirement.text, ...bullets.map((b) => b.text)], userId);
  const [requirementVector, ...bulletVectors] = vectors;
  const similarities = bulletVectors.map((vector) => cosineSimilarity(requirementVector, vector));
  const bestIndex = similarities.reduce((best, sim, i) => (sim > similarities[best] ? i : best), 0);
  const bestSimilarity = similarities[bestIndex] ?? 0;
  const bestBullet = bullets[bestIndex];

  if (bestSimilarity >= MET_SIMILARITY) {
    return { requirement_id: requirement.id, status: "met", evidence_bullet_ids: [bestBullet.id], matched_via: "embedding" };
  }
  if (bestSimilarity >= PARTIAL_SIMILARITY) {
    return { requirement_id: requirement.id, status: "partial", evidence_bullet_ids: [bestBullet.id], matched_via: "embedding" };
  }
  if (bestSimilarity < LOW_SIMILARITY || !judge) {
    return { requirement_id: requirement.id, status: "missing", evidence_bullet_ids: [], matched_via: "embedding" };
  }

  const verdict = await judge(requirement.text, facts, userId);
  const evidenceBulletIds = [
    ...new Set(verdict.fact_ids.map((factId) => facts.find((f) => f.id === factId)?.bullet_id).filter((id): id is string => !!id)),
  ];
  return { requirement_id: requirement.id, status: verdict.verdict, evidence_bullet_ids: evidenceBulletIds, matched_via: "llm" };
}
