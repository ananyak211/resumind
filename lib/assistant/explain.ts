import type { RuleCheck } from "@/lib/validator/types";

const MESSAGES: Record<string, (detail?: string) => string> = {
  V1: (detail) => `I can't add that number${detail ? ` (${detail})` : ""} because it isn't in your resume. Tell me the figure and I'll add it.`,
  V2: (detail) => `I can't add that${detail ? ` (${detail})` : ""} because it isn't in your resume yet.`,
  V4: () => "I can't make this sound like you did more than you described.",
  V5: () => "I can't add a claim like that without something in your resume to back it up.",
  V6: () => "I can only use the job's wording if your resume already describes the same thing.",
  V7: () => "That change doesn't fit this bullet's line, even after a shorter try.",
  V8: () => "That isn't clearly supported by what's already in your resume.",
};

/** M5-4: "blocked changes are explained" with the PRD's own example wording ("I can't add
 * '30% growth' because it isn't in your resume. Tell me the figure and I'll add it.") - this
 * builds that explanation deterministically from the validator's own result, rather than
 * trusting the model to phrase its own refusal consistently. */
export function explainBlockedChange(violations: RuleCheck[]): string {
  const first = violations[0];
  if (!first) return "I can't make that change with what's in your resume right now.";
  return (MESSAGES[first.rule] ?? (() => "I can't make that change with what's in your resume right now."))(first.detail);
}
