import { z } from "zod";

/** prompts/analysis-fix@v1.md's output - not a PRD 17.2 prompt, see that file's own comment. */
export const analysisFixOutputSchema = z.object({
  needs_input: z.boolean(),
  question: z.string().nullable(),
  proposed: z.string().nullable(),
});
export type AnalysisFixOutput = z.infer<typeof analysisFixOutputSchema>;

/**
 * PATCH /api/analysis-issues/:id (PRD 16.5, M3-4/M3-5/M3-6):
 * - "fix_with_ai": generates a proposal or a clarifying question - doesn't change the score
 *   or the issue's status yet (M3-6: only an *accepted* fix does).
 * - "answer_clarification": re-asks with the user's answer folded in as a new fact.
 * - "accept": applies `text` (the AI's proposal, confirmed, or the user's own rewrite - "Edit
 *   myself" is the same action with self-written text) to the bullet and marks the issue
 *   Fixed. `text` is optional because not every issue is bullet-level (missing contact
 *   fields, date gaps, length, ATS risks have no single bullet to rewrite) - accepting one of
 *   those just marks it Fixed on the assumption the user fixed it elsewhere.
 * - "dismiss": marks the issue Dismissed; the score is unaffected either way.
 */
export const analysisIssueActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("fix_with_ai") }),
  z.object({ action: z.literal("answer_clarification"), answer: z.string().min(1) }),
  z.object({ action: z.literal("accept"), text: z.string().min(1).optional() }),
  z.object({ action: z.literal("dismiss") }),
]);
export type AnalysisIssueAction = z.infer<typeof analysisIssueActionSchema>;
