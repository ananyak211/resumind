import { z } from "zod";

import { clarificationStatusSchema, suggestionStatusSchema, tailorSessionStatusSchema } from "@/lib/types/enums";

// tailor_sessions (PRD 16.3, Module 4) - supabase/migrations/0007_tailor_sessions.sql

export const tailorSessionSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  base_version_id: z.uuid(),
  job_id: z.uuid(),
  output_version_id: z.uuid().nullable(),
  status: tailorSessionStatusSchema,
  match_report: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type TailorSession = z.infer<typeof tailorSessionSchema>;

// suggestions (PRD 16.3, M4-11/M4-12) - supabase/migrations/0008_suggestions.sql

export const suggestionSchema = z.object({
  id: z.uuid(),
  session_id: z.uuid(),
  bullet_id: z.string(),
  requirement_ids: z.array(z.string()),
  original_text: z.string(),
  proposed_text: z.string().nullable(),
  user_text: z.string().nullable(),
  cited_fact_ids: z.array(z.string()),
  reason: z.string().nullable(),
  validation: z.record(z.string(), z.unknown()).nullable(),
  status: suggestionStatusSchema,
  decided_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

/** POST /api/suggestions/:id/decision (PRD 16.5) - accept, reject, edit with text, or revert
 * back to pending (M4-12's "Undo" - not a distinct endpoint, since undoing is just re-applying
 * the state the card was in before the decision that's being undone). */
export const suggestionDecisionSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("accepted") }),
  z.object({ status: z.literal("rejected") }),
  z.object({ status: z.literal("edited"), user_text: z.string().min(1) }),
  z.object({ status: z.literal("pending") }),
]);
export type SuggestionDecision = z.infer<typeof suggestionDecisionSchema>;

// clarifications (PRD 16.3, M4-19..M4-23) - supabase/migrations/0009_clarifications.sql

export const clarificationSchema = z.object({
  id: z.uuid(),
  session_id: z.uuid(),
  requirement_id: z.string(),
  question: z.string(),
  answer: z.record(z.string(), z.unknown()).nullable(),
  status: clarificationStatusSchema,
  created_fact_id: z.uuid().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type Clarification = z.infer<typeof clarificationSchema>;

/** POST /api/clarifications/:id/answer (PRD 16.5, M4-20/M4-22). */
export const clarificationAnswerSchema = z.discriminatedUnion("answered", [
  z.object({ answered: z.literal(false) }), // "No": requirement stays Missing, no details collected
  z.object({
    answered: z.literal(true),
    what: z.string().min(1),
    where: z.string().min(1),
    when: z.string().min(1),
    result: z.string().optional(),
  }),
]);
export type ClarificationAnswer = z.infer<typeof clarificationAnswerSchema>;
