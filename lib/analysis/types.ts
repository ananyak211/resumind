export type IssueSeverity = "critical" | "important" | "minor";

/** M3-2: fixed deduction per severity, stored positive (score = 100 - sum of active issues'
 * points). */
export const SEVERITY_POINTS: Record<IssueSeverity, number> = { critical: 5, important: 4, minor: 2 };

export interface IssueCandidate {
  /** Which check produced this - not persisted, useful for routing "Fix with AI" (M3-5) and
   * for tests; the `analysis_issues` row itself only has `title`. */
  checkId: string;
  severity: IssueSeverity;
  title: string;
  /** M3-4 "What we found" - quotes the offending bullet/field. */
  found: string | null;
  /** M3-4 "How to fix". */
  how_to_fix: string;
  bullet_id: string | null;
}

/** Structural signals Module 1's doc service can see in the original DOCX but the content
 * JSON itself doesn't carry (M3-3's ATS risks) - null fields mean "unknown for this resume"
 * (a PDF-sourced/template-mode master has no original DOCX to scan). */
export interface AtsRisks {
  has_tables: boolean | null;
  has_images: boolean | null;
  has_header_footer_content: boolean | null;
}
