import type { DefendYourResumeItem, GapPrepItem, PrepQuestion } from "@/lib/types/tracker";
import type { InterviewQuestionsOutput } from "@/lib/types/interview-prep";

/** M10-2's acceptance criterion: "every talking point links to at least one fact" - drops any
 * talking point whose fact_id isn't a real id in the ledger, the same discipline
 * lib/llm/fact-extraction.ts already applies to bullet_id. A question left with zero talking
 * points after filtering is dropped entirely - an unsupported question is worse than no
 * question (the user can't say anything specific about it anyway). */
export function filterQuestionsToCitedFacts(questions: InterviewQuestionsOutput["questions"], knownFactIds: Set<string>): PrepQuestion[] {
  return questions
    .map((q) => ({ ...q, talking_points: q.talking_points.filter((tp) => knownFactIds.has(tp.fact_id)) }))
    .filter((q) => q.talking_points.length > 0);
}

/** Drops a "defend your resume" entry whose bullet_id isn't a real bullet in the sent version -
 * same reasoning as above, applied to M10-4. */
export function filterDefendYourResumeToRealBullets(
  items: InterviewQuestionsOutput["defend_your_resume"],
  bullets: { id: string; text: string }[],
): DefendYourResumeItem[] {
  const byId = new Map(bullets.map((b) => [b.id, b.text]));
  return items
    .filter((item) => byId.has(item.bullet_id))
    .map((item) => ({ bullet_id: item.bullet_id, bullet_text: byId.get(item.bullet_id)!, follow_up_questions: item.follow_up_questions }));
}

const CLAIMS_EXPERIENCE_RE = /\bi\s*('ve|have|did|led|built|managed|ran|shipped|delivered|created|developed|implemented|owned|drove)\b/i;

/** M10-3's acceptance criterion: "gap prep never suggests claiming experience the user does
 * not have". The prompt already instructs this, but a model can still slip - this is a
 * deterministic backstop, same role runValidation plays for Module 4's suggestions. A gap-prep
 * answer that reads like a first-person claim of having done the thing is replaced with a
 * safe, generic fallback rather than shown as-is. */
export function sanitizeGapPrepItem(item: GapPrepItem): GapPrepItem {
  if (!CLAIMS_EXPERIENCE_RE.test(item.how_to_discuss)) return item;
  return {
    ...item,
    how_to_discuss:
      "Be upfront that this isn't something you've done yet, point to the closest related experience you do have, and mention how you'd approach learning it.",
  };
}
