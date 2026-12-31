import { z } from "zod";

// cover_letters (PRD 16.3, Module 6) - supabase/migrations/0011_cover_letters.sql

export const coverLetterToneSchema = z.enum(["professional", "warm", "concise"]);
export type CoverLetterTone = z.infer<typeof coverLetterToneSchema>;

export const coverLetterLengthSchema = z.enum(["short", "standard", "detailed"]);
export type CoverLetterLength = z.infer<typeof coverLetterLengthSchema>;

export const coverLetterSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  job_id: z.uuid(),
  version_id: z.uuid().nullable(),
  tone: coverLetterToneSchema.nullable(),
  length: coverLetterLengthSchema.nullable(),
  content: z.string().nullable(),
  docx_path: z.string().nullable(),
  pdf_path: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});
export type CoverLetter = z.infer<typeof coverLetterSchema>;

/** POST /api/cover-letters (PRD M6-1/M6-2). */
export const coverLetterCreateSchema = z.object({
  job_id: z.uuid(),
  version_id: z.uuid().optional(), // defaults server-side to the tailored version for that job
  hiring_manager_name: z.string().optional(),
  why_this_company: z.string().optional(), // user's own words only - never fabricated (CLAUDE.md)
  tone: coverLetterToneSchema.default("professional"),
  length: coverLetterLengthSchema.default("standard"),
});
export type CoverLetterCreate = z.infer<typeof coverLetterCreateSchema>;

/** The drafting prompt's output (prompts/cover-letter@v1.md) - not a PRD 17.2 prompt, see that
 * file's own comment. Plain paragraphs; the DOCX/PDF header carries name and contact (M6-6). */
export const coverLetterDraftOutputSchema = z.object({ body_paragraphs: z.array(z.string()) });
export type CoverLetterDraftOutput = z.infer<typeof coverLetterDraftOutputSchema>;

export const COVER_LETTER_TARGET_WORDS: Record<CoverLetterLength, number> = { short: 150, standard: 250, detailed: 350 };

/** POST /api/cover-letters/:id/regenerate (M6-5's paragraph-level "Regenerate"). */
export const coverLetterRegenerateSchema = z.object({ paragraph_index: z.number().int().nonnegative(), instruction: z.string().max(200).optional() });
export type CoverLetterRegenerate = z.infer<typeof coverLetterRegenerateSchema>;

/** prompts/cover-letter-paragraph@v1.md's output. */
export const coverLetterParagraphOutputSchema = z.object({ paragraph: z.string() });
export type CoverLetterParagraphOutput = z.infer<typeof coverLetterParagraphOutputSchema>;
