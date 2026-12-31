import { z } from "zod";

// --- LLM prompt I/O (not PRD 17.2 prompts - Module 10 has none specified there; the actual
// persisted shape, prepSetContentSchema, lives in lib/types/tracker.ts next to prepSetSchema) --

/** prompts/interview-questions@v1.md's output (M10-1/M10-2/M10-4/M10-6). */
export const interviewQuestionsOutputSchema = z.object({
  questions: z.array(
    z.object({
      type: z.enum(["role_specific", "behavioural", "resume_deep_dive", "motivation"]),
      question: z.string(),
      talking_points: z.array(z.object({ text: z.string(), fact_id: z.string() })),
    }),
  ),
  defend_your_resume: z.array(z.object({ bullet_id: z.string(), follow_up_questions: z.array(z.string()) })),
  questions_to_ask: z.array(z.string()),
});
export type InterviewQuestionsOutput = z.infer<typeof interviewQuestionsOutputSchema>;

/** prompts/gap-prep@v1.md's output (M10-3). */
export const gapPrepOutputSchema = z.object({
  items: z.array(z.object({ requirement: z.string(), how_to_discuss: z.string() })),
});
export type GapPrepOutput = z.infer<typeof gapPrepOutputSchema>;

/** prompts/practice-feedback@v1.md's output (M10-5). No numeric score anywhere in this shape -
 * "no score inflation" is handled structurally by never producing a score to inflate. */
export const practiceFeedbackOutputSchema = z.object({
  structure_feedback: z.string(),
  specificity_feedback: z.string(),
  length_feedback: z.string(),
});
export type PracticeFeedbackOutput = z.infer<typeof practiceFeedbackOutputSchema>;

/** POST /api/interviews/:id/prep (PRD 16.5). */
export const generatePrepRequestSchema = z.object({ regenerate: z.boolean().optional() });

/** POST /api/interview-prep/practice (M10-5). */
export const practiceRequestSchema = z.object({
  question: z.string().min(1),
  answer: z.string().min(1).max(4000),
});
export type PracticeRequest = z.infer<typeof practiceRequestSchema>;
