import { z } from "zod";

/**
 * One Zod enum + TS union per constrained column (see the `check (... in (...))` constraints
 * in supabase/migrations/*.sql) - kept here, not duplicated per schema file, so a DB-level
 * constraint and its application-level validation can never drift apart silently.
 */

export const sourceFormatSchema = z.enum(["docx", "pdf"]);
export type SourceFormat = z.infer<typeof sourceFormatSchema>;

export const resumeModeSchema = z.enum(["native", "template"]);
export type ResumeMode = z.infer<typeof resumeModeSchema>;

export const versionKindSchema = z.enum(["master", "tailored"]);
export type VersionKind = z.infer<typeof versionKindSchema>;

export const factSourceSchema = z.enum(["parsed", "user_confirmed"]);
export type FactSource = z.infer<typeof factSourceSchema>;

export const jobSourceSchema = z.enum(["manual", "recommended"]);
export type JobSource = z.infer<typeof jobSourceSchema>;

export const requirementImportanceSchema = z.enum(["must", "nice"]);
export type RequirementImportance = z.infer<typeof requirementImportanceSchema>;

export const suggestionStatusSchema = z.enum(["pending", "accepted", "edited", "rejected"]);
export type SuggestionStatus = z.infer<typeof suggestionStatusSchema>;

export const analysisIssueSeveritySchema = z.enum(["critical", "important", "minor"]);
export type AnalysisIssueSeverity = z.infer<typeof analysisIssueSeveritySchema>;

export const analysisIssueStatusSchema = z.enum(["active", "fixed", "dismissed"]);
export type AnalysisIssueStatus = z.infer<typeof analysisIssueStatusSchema>;

export const applicationStatusSchema = z.enum([
  "saved",
  "applied",
  "screening",
  "interviewing",
  "offer",
  "rejected",
  "withdrawn",
]);
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;

export const chatRoleSchema = z.enum(["user", "assistant"]);
export type ChatRole = z.infer<typeof chatRoleSchema>;

/**
 * Not a `check` constraint in the database (left open deliberately - see
 * supabase/migrations/0007_tailor_sessions.sql and 0009_clarifications.sql), so this is this
 * app's own contract rather than the database's. Narrow it here if/when a fixed set of values
 * is settled on; until then, prefer this union in new code over a bare `string` so at least
 * typos are caught, without claiming a guarantee the database doesn't actually enforce.
 */
export const tailorSessionStatusSchema = z.enum(["pending", "matching", "ready", "finalized", "failed"]);
export type TailorSessionStatus = z.infer<typeof tailorSessionStatusSchema>;

export const clarificationStatusSchema = z.enum(["pending", "answered_yes", "answered_no"]);
export type ClarificationStatus = z.infer<typeof clarificationStatusSchema>;
