import { z } from "zod";

/**
 * The resume content JSON (PRD 16.4) - what's stored in `resume_versions.content`. This is the
 * one shape every later module reads and writes: parsing produces it, the editor edits it, the
 * tailoring workspace diffs against it, and export (DOCX/PDF) walks it bullet by bullet using
 * each bullet's `anchor` to find the exact paragraph/run to change.
 *
 * A section with no distinct roles (Skills, Summary) is modelled as a section with a single
 * entry whose `title`/`org`/`start`/`end` are empty strings and whose `bullets` hold its actual
 * content lines - the PRD's example JSON only shows an "experience"-shaped section, so this is
 * this app's own convention for the other section kinds, not something the PRD states
 * explicitly.
 */

export const anchorSchema = z.object({
  paragraph: z.number().int().nonnegative(),
  runs: z.array(z.number().int().nonnegative()),
  style: z.string(),
  line_budget_chars: z.number().int().positive(),
});
export type Anchor = z.infer<typeof anchorSchema>;

export const bulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  anchor: anchorSchema,
});
export type Bullet = z.infer<typeof bulletSchema>;

export const entrySchema = z.object({
  id: z.string(),
  title: z.string(),
  org: z.string(),
  location: z.string(),
  /** "YYYY-MM" */
  start: z.string(),
  /** "YYYY-MM" or "present" */
  end: z.string(),
  bullets: z.array(bulletSchema),
});
export type Entry = z.infer<typeof entrySchema>;

export const sectionSchema = z.object({
  id: z.string(),
  /** Free text, e.g. "experience", "education", "skills", "projects" - not a fixed enum; the
   * original resume's own section naming/order is kept as-is (PRD M1-5). */
  kind: z.string(),
  heading: z.string(),
  order: z.number().int(),
  entries: z.array(entrySchema),
});
export type Section = z.infer<typeof sectionSchema>;

export const contactSchema = z.object({
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  location: z.string(),
  links: z.array(z.string()),
});
export type Contact = z.infer<typeof contactSchema>;

export const parseWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  section_id: z.string().nullable().optional(),
  entry_id: z.string().nullable().optional(),
  field: z.string().nullable().optional(),
});
export type ParseWarning = z.infer<typeof parseWarningSchema>;

export const resumeContentSchema = z.object({
  contact: contactSchema,
  sections: z.array(sectionSchema),
  /** Not part of PRD 16.4's own shape - low-confidence flags from the doc service's parse
   * (M1-7: "low-confidence fields highlighted amber"), carried on the master version only long
   * enough for the review screen to render them and for a correction to clear them. Absent on
   * any version after the user confirms the review. */
  review_warnings: z.array(parseWarningSchema).optional(),
});
export type ResumeContent = z.infer<typeof resumeContentSchema>;
