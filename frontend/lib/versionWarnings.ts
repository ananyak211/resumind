import type { Suggestion, VersionResponse } from "@/lib/types";

export type ExportWarning = VersionResponse["export_warnings"][number];

/** Identifies the changed bullet for a warning by its supporting requirement, when known. */
export function warningLabel(warning: ExportWarning, suggestions: Suggestion[]): string {
  const suggestion = suggestions.find((s) => s.bullet_id === warning.block_id);
  return suggestion ? `"${suggestion.supporting_requirement}"` : `Bullet ${warning.block_id}`;
}

/** One line per warning, reading as a sentence rather than exposing the raw backend message shape. */
export function warningDescription(warning: ExportWarning, suggestions: Suggestion[]): string {
  const label = warningLabel(warning, suggestions);
  return warning.applied
    ? `${label}: applied, but ${warning.message}`
    : `${label}: not applied — ${warning.message}`;
}

/** A one-sentence summary for the confirmation step, split by whether the change landed at all. */
export function warningsSummary(warnings: ExportWarning[]): string {
  const skipped = warnings.filter((w) => !w.applied).length;
  const flattened = warnings.filter((w) => w.applied).length;
  const parts: string[] = [];
  if (skipped > 0) {
    parts.push(`${skipped} ${skipped === 1 ? "change" : "changes"} couldn't be written safely and kept your original wording`);
  }
  if (flattened > 0) {
    parts.push(`${flattened} ${flattened === 1 ? "change" : "changes"} went in but lost some formatting, like bold or italics`);
  }
  return parts.join("; ") + ".";
}
