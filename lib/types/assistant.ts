import { z } from "zod";

/**
 * Module 5's assistant output. Not a PRD 17.2 prompt (the PRD only specifies P1-P6, for
 * Modules 1-4) - `/prompts/assistant@v1.md` is this app's own prompt, following the same
 * conventions (JSON-schema output, untrusted-data tags, no fabrication) since the PRD gives
 * Module 5 the same truthfulness rules without a literal prompt text.
 */
export const assistantOutputSchema = z.object({
  reply: z.string(),
  mode: z.enum(["answer", "edits", "refused"]),
  proposed_changes: z.array(
    z.object({
      bullet_id: z.string(),
      proposed: z.string(),
      cited_fact_ids: z.array(z.string()),
      reason: z.string(),
    }),
  ),
});
export type AssistantOutput = z.infer<typeof assistantOutputSchema>;

/** One proposed change after the validator has run on it (M5-4) - what the chat UI actually
 * renders as a diff card. A "block" here becomes `reply`'s explanation instead of a card. */
export const assistantProposedChangeSchema = z.object({
  bullet_id: z.string(),
  original: z.string(),
  proposed: z.string(),
  reason: z.string(),
  cited_fact_ids: z.array(z.string()),
  validation_status: z.enum(["pass", "block"]),
  validation_detail: z.string().nullable(),
});
export type AssistantProposedChange = z.infer<typeof assistantProposedChangeSchema>;

/** POST /api/assistant (PRD 16.5, M5-1). */
export const assistantRequestSchema = z.object({
  context_type: z.enum(["resume", "tailor_session"]),
  context_id: z.uuid(),
  instruction: z.string().min(1).max(2000),
});
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

/** M5-2's five quick actions, each just a canned instruction. */
export const QUICK_ACTIONS = [
  { key: "tighten", label: "Tighten to one page", instruction: "Tighten this resume so it fits on one page." },
  { key: "lead_with_results", label: "Lead with results", instruction: "Rewrite the bullets that can to lead with their result or number." },
  { key: "rewrite_summary", label: "Rewrite summary for this job", instruction: "Rewrite my summary bullet to speak to this job." },
  { key: "fix_tense", label: "Fix tense and consistency", instruction: "Fix any inconsistent verb tense across my bullets." },
  { key: "explain_gaps", label: "Explain my gaps for this job", instruction: "Which requirements for this job does my resume not clearly show, and why?" },
] as const;
