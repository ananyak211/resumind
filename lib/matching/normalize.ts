import { DEFAULT_TERM_MAP, type TermMap } from "@/lib/validator/term-map";

/** Lowercases, strips punctuation, and collapses whitespace - the common ground every other
 * normalisation step (plurals, synonyms) compares against (PRD 17.1 step 4, M4-7). */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strips a trailing "s" so "experiments"/"interviews" match their singular form too - a
 * deliberately simple stemmer; the synonym list (term-map.json) covers everything irregular. */
function singularize(word: string): string {
  return word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

function normalizedWords(text: string): Set<string> {
  return new Set(normalizeText(text).split(" ").filter(Boolean).map(singularize));
}

/** True if `keyword` (or an equivalent from the term map - "A/B tests" ↔ "A/B experiments",
 * "PRD" ↔ "PRDs") already appears in `resumeText`. This is M4-9's "never Missing if the
 * keyword or an equivalent already appears" check, run before embeddings/LLM so an exact or
 * near-exact hit never needs either. */
export function keywordPresent(keyword: string, resumeText: string, termMap: TermMap = DEFAULT_TERM_MAP): boolean {
  const normalizedResume = normalizeText(resumeText);
  const normalizedKeyword = normalizeText(keyword);
  if (!normalizedKeyword) return false;

  if (normalizedResume.includes(normalizedKeyword)) return true;

  const resumeWords = normalizedWords(resumeText);
  const keywordWords = normalizedKeyword.split(" ").filter(Boolean).map(singularize);
  if (keywordWords.length > 0 && keywordWords.every((word) => resumeWords.has(word))) return true;

  for (const [term, equivalents] of Object.entries(termMap)) {
    const candidates = [term, ...equivalents];
    const keywordMatchesEntry = candidates.some((c) => normalizeText(c) === normalizedKeyword);
    if (!keywordMatchesEntry) continue;
    if (candidates.some((c) => normalizedResume.includes(normalizeText(c)))) return true;
  }

  return false;
}

/** Every keyword in a requirement that's already present (via `keywordPresent`) somewhere in
 * the resume's bullet text - used to short-circuit a requirement straight to "met" without
 * ever calling embeddings or the LLM (PRD 17.1 step 4: "Normalise... then embeddings, then a
 * model check for borderline cases"). */
export function matchedKeywords(keywords: string[], resumeText: string, termMap: TermMap = DEFAULT_TERM_MAP): string[] {
  return keywords.filter((keyword) => keywordPresent(keyword, resumeText, termMap));
}
