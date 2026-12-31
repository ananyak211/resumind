import { NO_CHANGE } from "@/lib/llm/rewrite";
import { runValidation } from "@/lib/validator";
import type { EntailmentJudge } from "@/lib/validator/types";
import type { TermMap } from "@/lib/validator/term-map";
import type { Anchor } from "@/lib/types/resume-content";
import type { RewriteOutput } from "@/lib/types/matching";

export interface GeneratedSuggestion {
  bullet_id: string;
  requirement_ids: string[];
  original_text: string;
  proposed_text: string;
  cited_fact_ids: string[];
  reason: string;
  validation: Awaited<ReturnType<typeof runValidation>>;
  status: "pending";
}

export type Rewriter = (params: {
  original: string;
  facts: { id: string; type: string; value: string | null }[];
  requirement: { id: string; text: string };
  termMap: TermMap;
  lineBudgetChars: number;
  userId: string;
}) => Promise<RewriteOutput>;

/**
 * PRD 17.1 steps 6-8 / M4-10..M4-14: rewrites one bullet toward the requirement(s) that target
 * it, then runs the validator. A validator "block" or "regenerate_shorter" gets exactly one
 * regenerate attempt (tightening the line budget to bias the retry toward brevity) before the
 * suggestion is dropped (PRD 7.6 flowchart: "Fail -> Regenerate once, then drop") - this
 * function returns `null` for every outcome that isn't a shown card: no_change (rule 6 of P4),
 * a still-failing regenerate, or V9 (another suggestion already open on this bullet).
 */
export async function generateSuggestion(params: {
  requirement: { id: string; text: string };
  requirementIds: string[];
  bullet: { id: string; text: string; anchor: Anchor };
  facts: { id: string; type: string; value: string | null; bullet_id: string }[];
  termMap: TermMap;
  userId: string;
  rewriter: Rewriter;
  judge?: EntailmentJudge;
  hasOtherOpenSuggestionForBullet?: boolean;
}): Promise<GeneratedSuggestion | null> {
  const { requirement, requirementIds, bullet, facts, termMap, userId, rewriter, judge, hasOtherOpenSuggestionForBullet } = params;

  if (hasOtherOpenSuggestionForBullet) return null; // V9: queued, not generated now

  const bulletFacts = facts.filter((f) => f.bullet_id === bullet.id);

  const attempt = async (lineBudgetChars: number) =>
    rewriter({ original: bullet.text, facts: bulletFacts, requirement, termMap, lineBudgetChars, userId });

  let output = await attempt(bullet.anchor.line_budget_chars);
  if (output.proposed === NO_CHANGE) return null; // M4-10/rule 6: no honest improvement found

  let validation = await runValidation(
    { original: bullet.text, proposed: output.proposed, facts: bulletFacts, anchor: bullet.anchor, termMap },
    { judge, userId },
  );

  if (validation.status === "block" || validation.status === "regenerate_shorter") {
    const tighterBudget = Math.round(bullet.anchor.line_budget_chars * 0.9);
    output = await attempt(tighterBudget);
    if (output.proposed === NO_CHANGE) return null;
    validation = await runValidation(
      { original: bullet.text, proposed: output.proposed, facts: bulletFacts, anchor: bullet.anchor, termMap },
      { judge, userId },
    );
  }

  if (validation.status !== "pass") return null; // still failing after the one regenerate - drop

  return {
    bullet_id: bullet.id,
    requirement_ids: requirementIds,
    original_text: bullet.text,
    proposed_text: output.proposed,
    cited_fact_ids: output.cited_fact_ids,
    reason: output.reason,
    validation,
    status: "pending",
  };
}
