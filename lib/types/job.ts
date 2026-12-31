import { z } from "zod";

import { jobSourceSchema, requirementImportanceSchema } from "@/lib/types/enums";

// jobs (PRD 16.3) - supabase/migrations/0005_jobs.sql

/** Module 8's computed fit (M8-2/M8-3): same matcher as Module 4 (lib/matching), never text
 * similarity alone. `top_met` pairs each Met requirement with its evidence bullet's actual
 * text (PRD 11 acceptance criterion: "shows why it fits with at least one evidence bullet" -
 * the requirement text alone wouldn't satisfy that). `top_missing` is a single requirement
 * text (the card shows one), null when nothing's Missing. */
export const jobFitReportSchema = z.object({
  fit_score: z.number().min(0).max(100),
  top_met: z.array(z.object({ requirement: z.string(), evidence: z.string() })).max(3),
  top_missing: z.string().nullable(),
});
export type JobFitReport = z.infer<typeof jobFitReportSchema>;

export const jobSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  title: z.string().nullable(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  seniority: z.string().nullable(),
  raw_text: z.string().min(1),
  parsed: z.record(z.string(), z.unknown()).nullable(),
  url: z.url().nullable(),
  source: jobSourceSchema,
  external_id: z.string().nullable(),
  /** supabase/migrations/0024_jobs_recommendations.sql - not in PRD 16.3's own column list. */
  posted_at: z.iso.datetime({ offset: true }).nullable(),
  dismissed: z.boolean(),
  fit_report: jobFitReportSchema.nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type Job = z.infer<typeof jobSchema>;

/** PRD M4-1: what the paste-a-JD form actually submits. */
export const jobCreateSchema = z.object({
  raw_text: z.string().min(300).max(15_000),
  title: z.string().optional(),
  company: z.string().optional(),
  url: z.url().optional(),
});
export type JobCreate = z.infer<typeof jobCreateSchema>;

// job_requirements (PRD 16.3, 16.1 pgvector) - supabase/migrations/0006_job_requirements.sql

export const jobRequirementSchema = z.object({
  id: z.uuid(),
  job_id: z.uuid(),
  text: z.string(),
  kind: z.string().nullable(),
  importance: requirementImportanceSchema,
  keywords: z.array(z.string()),
  /** vector(1536) - the embedding model's dimension (PRD 16.1). Omitted from most API
   * responses (it's large and never rendered); present here for completeness. */
  embedding: z.array(z.number()).length(1536).nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type JobRequirement = z.infer<typeof jobRequirementSchema>;
