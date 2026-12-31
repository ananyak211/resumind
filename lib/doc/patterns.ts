// Unicode-aware classes, so non-ASCII names, emails and digits match.
const D = String.raw`\p{Nd}`;

export const EMAIL_RE = new RegExp(String.raw`[\p{L}\p{N}_.+-]+@[\p{L}\p{N}_-]+\.[\p{L}\p{N}_.-]+`, "u");
export const PHONE_RE = new RegExp(String.raw`(?:\+?${D}{1,3}[\s.-]?)?\(?${D}{2,4}\)?[\s.-]?${D}{3,4}[\s.-]?${D}{3,4}`, "u");
export const URL_RE_GLOBAL = /https?:\/\/\S+|(?:www\.)?linkedin\.com\/\S+/giu;

const MONTH = String.raw`(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?`;
const DATE_RANGE_RE = new RegExp(
  String.raw`(?:${MONTH}\s+${D}{4}|${D}{4})\s*[-–—to]+\s*(?:${MONTH}\s+${D}{4}|${D}{4}|[Pp]resent|[Cc]urrent)`,
  "iu",
);
const SINGLE_DATE_RE = new RegExp(String.raw`(?:${MONTH}\s+${D}{4}|${D}{4})`, "iu");
const BULLET_GLYPH_RE = /^\s*[•●▪○◦\-–*]\s+/u;

const KNOWN_SECTION_WORDS: [string, string][] = [
  ["summary", "summary"],
  ["profile", "summary"],
  ["objective", "summary"],
  ["experience", "experience"],
  ["employment", "experience"],
  ["work history", "experience"],
  ["education", "education"],
  ["skills", "skills"],
  ["technical skills", "skills"],
  ["projects", "projects"],
  ["certifications", "other"],
  ["achievements", "other"],
];

export function findUrls(text: string): string[] {
  return [...text.matchAll(URL_RE_GLOBAL)].map((m) => m[0]);
}

export function looksLikeBulletText(text: string): boolean {
  return BULLET_GLYPH_RE.test(text);
}

export function stripBulletGlyph(text: string): string {
  return text.replace(BULLET_GLYPH_RE, "").trim();
}

export function classifySectionKind(heading: string): string {
  const lowered = heading.trim().toLowerCase();
  for (const [word, kind] of KNOWN_SECTION_WORDS) if (lowered.includes(word)) return kind;
  return "other";
}

/** [start, end, matchedSubstring], or nulls when the line has no date at all. Falls back to a
 * single date (e.g. "May 2024") with an empty end. */
export function extractDateRange(text: string): [string | null, string | null, string | null] {
  const range = DATE_RANGE_RE.exec(text);
  if (range) {
    const matched = range[0];
    const sep = /[-–—]|\bto\b/i.exec(matched);
    if (sep) {
      const start = matched.slice(0, sep.index).trim();
      let end = matched.slice(sep.index + sep[0].length).trim();
      if (["present", "current"].includes(end.toLowerCase())) end = "present";
      return [start, end, matched];
    }
  }
  const single = SINGLE_DATE_RE.exec(text);
  if (single) return [single[0].trim(), "", single[0]];
  return [null, null, null];
}

export function containsDate(text: string): boolean {
  return SINGLE_DATE_RE.test(text);
}

/** Best-effort [title, org, location, start, end] for a role/entry header line. */
export function splitEntryHeader(text: string): [string, string, string, string, string] {
  const [start, end, matched] = extractDateRange(text);
  let remainder = matched ? text.replace(matched, "") : text;
  remainder = remainder.replace(/[\s|,–—-]+$/u, "").trim();

  let title = remainder;
  let rest = "";
  const comma = remainder.indexOf(",");
  if (comma !== -1) {
    title = remainder.slice(0, comma).trim();
    rest = remainder.slice(comma + 1).trim();
  }

  let org = rest;
  let location = "";
  for (const delimiter of [" — ", " – ", " | "]) {
    const at = rest.indexOf(delimiter);
    if (at !== -1) {
      org = rest.slice(0, at).trim();
      location = rest.slice(at + delimiter.length).trim();
      break;
    }
  }
  return [title, org, location, start ?? "", end ?? ""];
}

export function upperRatio(text: string): number | null {
  const alpha = [...text].filter((c) => /\p{L}/u.test(c));
  if (alpha.length === 0) return null;
  return alpha.filter((c) => /\p{Lu}/u.test(c)).length / alpha.length;
}
