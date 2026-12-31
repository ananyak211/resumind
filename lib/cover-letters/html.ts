/**
 * Cover letter content (PRD M6-5) is stored as HTML `<p>` blocks - the rich-text editor's own
 * output (Tiptap, bold/italic only - no lists/headings, so every paragraph is exactly one
 * `<p>...</p>`). These helpers move between that storage format and the per-paragraph array
 * the UI and the paragraph-level "Regenerate" action both address by index.
 */

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Wraps plain text (e.g. a fresh AI draft paragraph) as one `<p>` block. */
export function textToParagraphHtml(text: string): string {
  return `<p>${escapeHtml(text)}</p>`;
}

/** Splits stored content into each `<p>`'s inner HTML (without the wrapping tag) - what each
 * paragraph's rich-text editor instance is given as its own content. */
export function splitParagraphsHtml(html: string): string[] {
  const matches = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)];
  if (matches.length === 0) return html.trim() ? [html] : [];
  return matches.map((m) => m[1]);
}

/** The inverse of splitParagraphsHtml - rewraps each paragraph's inner HTML for storage. */
export function joinParagraphsHtml(paragraphs: string[]): string {
  return paragraphs.map((p) => `<p>${p}</p>`).join("");
}

/** Strips tags for anywhere plain text is actually needed (e.g. sending a paragraph to an LLM
 * prompt that has no use for formatting). */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "");
}
