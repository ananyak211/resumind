import { z } from "zod";

import { applicationStatusSchema } from "@/lib/types/enums";

// applications (PRD 16.3, Module 9) - supabase/migrations/0012_applications.sql

export const contactsSchema = z.array(
  z.object({
    name: z.string().optional(),
    email: z.email().optional(),
    linkedin: z.url().optional(),
  }),
);
export type Contacts = z.infer<typeof contactsSchema>;

export const applicationSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  job_id: z.uuid(),
  version_id: z.uuid().nullable(),
  cover_letter_id: z.uuid().nullable(),
  status: applicationStatusSchema,
  applied_on: z.iso.date().nullable(),
  source: z.string().nullable(),
  contacts: contactsSchema.nullable(),
  notes: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type Application = z.infer<typeof applicationSchema>;

/** PATCH /api/applications (PRD M9-2): a status change, which also appends an
 * application_events row server-side - never both tables written from two separate calls. */
export const applicationStatusChangeSchema = z.object({
  id: z.uuid(),
  status: applicationStatusSchema,
});
export type ApplicationStatusChange = z.infer<typeof applicationStatusChangeSchema>;

/** POST /api/applications (M9-5): manual add, either an existing saved job or paste-a-JD/
 * enter-company-and-role inline (a new `jobs` row is created for either of those two). */
export const applicationCreateSchema = z
  .object({
    job_id: z.uuid().optional(),
    raw_text: z.string().min(300).max(15_000).optional(),
    company: z.string().optional(),
    title: z.string().optional(),
    version_id: z.uuid().optional(),
    source: z.string().optional(),
  })
  .refine((v) => Boolean(v.job_id || v.raw_text || v.company || v.title), {
    message: "A saved job, a pasted job description, or a company/role is required.",
  });
export type ApplicationCreate = z.infer<typeof applicationCreateSchema>;

/** PATCH /api/applications/:id (M9-4): everything about an application except its status,
 * which goes through applicationStatusChangeSchema so the timeline is never bypassed. */
export const applicationUpdateSchema = z.object({
  version_id: z.uuid().nullable().optional(),
  cover_letter_id: z.uuid().nullable().optional(),
  applied_on: z.iso.date().nullable().optional(),
  source: z.string().nullable().optional(),
  contacts: contactsSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
});
export type ApplicationUpdate = z.infer<typeof applicationUpdateSchema>;

// application_events (PRD 16.3, M9-4 "timeline") - supabase/migrations/0013_application_events.sql
// Append-only: no update/update schema - see the migration's RLS comment.

export const applicationEventSchema = z.object({
  id: z.uuid(),
  application_id: z.uuid(),
  from_status: applicationStatusSchema.nullable(),
  to_status: applicationStatusSchema,
  at: z.iso.datetime({ offset: true }),
});
export type ApplicationEvent = z.infer<typeof applicationEventSchema>;

// interviews (PRD 16.3, M9-7) - supabase/migrations/0014_interviews.sql

export const interviewSchema = z.object({
  id: z.uuid(),
  application_id: z.uuid(),
  round: z.string().nullable(),
  scheduled_at: z.iso.datetime({ offset: true }).nullable(),
  interviewer: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type Interview = z.infer<typeof interviewSchema>;

export const interviewCreateSchema = interviewSchema.pick({
  application_id: true,
  round: true,
  scheduled_at: true,
  interviewer: true,
});
export type InterviewCreate = z.infer<typeof interviewCreateSchema>;

// prep_sets (PRD 16.3, Module 10) - supabase/migrations/0015_prep_sets.sql

export const prepQuestionSchema = z.object({
  type: z.enum(["role_specific", "behavioural", "resume_deep_dive", "motivation"]),
  question: z.string(),
  /** STAR talking points, each grounded in a fact or a user-confirmed fact (PRD M10-2). */
  talking_points: z.array(z.object({ text: z.string(), fact_id: z.uuid() })),
});
export type PrepQuestion = z.infer<typeof prepQuestionSchema>;

/** M10-3: gap prep for a Missing/Partial requirement - "an honest way to discuss it", never a
 * claim of experience the user doesn't have (PRD 13 acceptance criterion). */
export const gapPrepItemSchema = z.object({
  requirement: z.string(),
  status: z.enum(["missing", "partial"]),
  how_to_discuss: z.string(),
});
export type GapPrepItem = z.infer<typeof gapPrepItemSchema>;

/** M10-4: "Defend your resume" - likely follow-up questions for one bullet in the sent
 * version. */
export const defendYourResumeItemSchema = z.object({
  bullet_id: z.string(),
  bullet_text: z.string(),
  follow_up_questions: z.array(z.string()),
});
export type DefendYourResumeItem = z.infer<typeof defendYourResumeItemSchema>;

/** What `prep_sets.questions` actually holds - a richer shape than "an array of questions"
 * (M10-1/M10-3/M10-4/M10-6 all saved together per M10-7's "saved per application and round"). */
export const prepSetContentSchema = z.object({
  questions: z.array(prepQuestionSchema),
  gap_prep: z.array(gapPrepItemSchema),
  defend_your_resume: z.array(defendYourResumeItemSchema),
  questions_to_ask: z.array(z.string()),
});
export type PrepSetContent = z.infer<typeof prepSetContentSchema>;

export const prepSetSchema = z.object({
  id: z.uuid(),
  interview_id: z.uuid(),
  questions: prepSetContentSchema.nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type PrepSet = z.infer<typeof prepSetSchema>;
