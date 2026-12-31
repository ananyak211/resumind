import { z } from "zod";

import { requirementImportanceSchema } from "@/lib/types/enums";

// Structured LLM outputs for Module 4's pipeline (PRD 17.1/17.2). None of these are database
// tables - job_requirements/suggestions/clarifications (lib/types/job.ts, tailoring.ts) are the
// persisted shapes; these are what the model returns before that persistence happens.

/** P2 · JD analysis (PRD 17.2) output, matching "JobAnalysis". */
export const jobAnalysisSchema = z.object({
  title: z.string().nullable(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  seniority: z.string().nullable(),
  requirements: z.array(
    z.object({
      text: z.string().min(1),
      kind: z.string().nullable(),
      importance: requirementImportanceSchema,
      keywords: z.array(z.string()),
    }),
  ),
  /** M4-4: set when the text isn't a JD, or covers more than one role. */
  needs_user_input: z.boolean(),
  needs_user_input_reason: z.string().nullable().optional(),
});
export type JobAnalysis = z.infer<typeof jobAnalysisSchema>;

/** P3 · Borderline match (PRD 17.2) output. Only called when normalisation + embeddings leave
 * the requirement ambiguous (PRD 17.1 step 4). */
export const borderlineMatchSchema = z.object({
  verdict: z.enum(["met", "partial", "missing"]),
  fact_ids: z.array(z.string()),
});
export type BorderlineMatch = z.infer<typeof borderlineMatchSchema>;

/** P4 · Rewrite (PRD 17.2) output. "no_change" (rule 6) means the model found no honest
 * improvement - the caller treats this like a dropped suggestion, not a validator failure. */
export const rewriteOutputSchema = z.object({
  proposed: z.string(),
  cited_fact_ids: z.array(z.string()),
  requirement_ids: z.array(z.string()),
  reason: z.string(),
});
export type RewriteOutput = z.infer<typeof rewriteOutputSchema>;

/** P5 · Clarifying question (PRD 17.2) output. */
export const clarifyingQuestionOutputSchema = z.object({
  question: z.string().min(1),
});
export type ClarifyingQuestionOutput = z.infer<typeof clarifyingQuestionOutputSchema>;

/** One requirement's match result (PRD 17.1 step 4, M4-6). Stored inside
 * `tailor_sessions.match_report.requirements` - not its own table. */
export const requirementMatchSchema = z.object({
  requirement_id: z.string(),
  status: z.enum(["met", "partial", "missing"]),
  evidence_bullet_ids: z.array(z.string()),
  matched_via: z.enum(["keyword", "embedding", "llm"]),
});
export type RequirementMatch = z.infer<typeof requirementMatchSchema>;

/** `tailor_sessions.match_report` (PRD 16.3, M4-8): coverage before/after and the per
 * requirement breakdown the Requirements tab renders. `coverage_after` is filled in once
 * suggestions start being accepted - absent while the session is still "matching"/"ready". */
export const matchReportSchema = z.object({
  coverage_before: z.number().min(0).max(100),
  coverage_after: z.number().min(0).max(100).nullable(),
  requirements: z.array(requirementMatchSchema),
});
export type MatchReport = z.infer<typeof matchReportSchema>;
