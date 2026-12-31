import { z } from "zod";

import {
  analysisIssueSeveritySchema,
  analysisIssueStatusSchema,
  factSourceSchema,
  resumeModeSchema,
  sourceFormatSchema,
  versionKindSchema,
} from "@/lib/types/enums";
import { resumeContentSchema } from "@/lib/types/resume-content";

// resumes (PRD 16.3) - supabase/migrations/0002_resumes.sql

export const parseStatusSchema = z.enum(["pending", "ready", "failed"]);
export type ParseStatus = z.infer<typeof parseStatusSchema>;

export const resumeSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  title: z.string().min(1),
  source_format: sourceFormatSchema,
  mode: resumeModeSchema,
  original_path: z.string().nullable(),
  current_master_version_id: z.uuid().nullable(),
  /** supabase/migrations/0019_resumes_parse_status.sql - not in PRD 16.3's own column list;
   * added because parsing runs in a background Inngest job and the client needs to learn the
   * outcome, including every error state in section 4. */
  parse_status: parseStatusSchema,
  parse_error: z.object({ code: z.string(), message: z.string() }).nullable(),
  /** supabase/migrations/0021_resumes_last_analyzed_at.sql - distinguishes "never analysed"
   * (M3's empty state) from "analysed with zero issues found" (an empty analysis_issues set
   * means either one). */
  last_analyzed_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type Resume = z.infer<typeof resumeSchema>;

// resume_versions (PRD 16.3) - supabase/migrations/0003_resume_versions.sql
// Immutable once inserted (CLAUDE.md rule 2) except for its label (0020_resume_versions_mutations.sql,
// M7-2's rename) - there is deliberately no general "update" schema here, only versionRenameSchema below.

export const resumeVersionSchema = z.object({
  id: z.uuid(),
  resume_id: z.uuid(),
  kind: versionKindSchema,
  parent_version_id: z.uuid().nullable(),
  job_id: z.uuid().nullable(),
  session_id: z.uuid().nullable(),
  label: z.string().nullable(),
  content: resumeContentSchema,
  docx_path: z.string().nullable(),
  pdf_path: z.string().nullable(),
  coverage_before: z.number().nullable(),
  coverage_after: z.number().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type ResumeVersion = z.infer<typeof resumeVersionSchema>;

/** PATCH /api/versions/:id (PRD 16.5, M7-2): the one mutation 0020's trigger allows. */
export const versionRenameSchema = z.object({ label: z.string().min(1) });
export type VersionRename = z.infer<typeof versionRenameSchema>;

// facts (PRD 16.3, M1-6) - supabase/migrations/0004_facts.sql

export const factSchema = z.object({
  id: z.uuid(),
  resume_id: z.uuid(),
  bullet_id: z.string(),
  type: z.string(),
  value: z.string().nullable(),
  unit: z.string().nullable(),
  verb_tier: z.number().int().min(1).max(5).nullable(),
  source: factSourceSchema,
  created_at: z.iso.datetime({ offset: true }),
});
export type Fact = z.infer<typeof factSchema>;

// analysis_issues (PRD 16.3, Module 3) - supabase/migrations/0010_analysis_issues.sql

export const analysisIssueSchema = z.object({
  id: z.uuid(),
  resume_id: z.uuid(),
  version_id: z.uuid().nullable(),
  severity: analysisIssueSeveritySchema,
  points: z.number().int(),
  title: z.string(),
  found: z.string().nullable(),
  how_to_fix: z.string().nullable(),
  bullet_id: z.string().nullable(),
  status: analysisIssueStatusSchema,
  created_at: z.iso.datetime({ offset: true }),
});
export type AnalysisIssue = z.infer<typeof analysisIssueSchema>;
