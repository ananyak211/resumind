import termMapJson from "@/lib/validator/term-map.json";

export type TermMap = Record<string, string[]>;

export const DEFAULT_TERM_MAP: TermMap = termMapJson;

function includesWord(text: string, phrase: string): boolean {
  return text.toLowerCase().includes(phrase.toLowerCase());
}

/** V6: a term from the map that appears in `proposed` but not in `original` is only allowed if
 * one of its mapped equivalents *does* appear in `original` - i.e. the model only ever swapped
 * in a JD-style synonym for wording that was genuinely already there, never introduced one
 * from nothing. Returns the disallowed terms found. */
export function disallowedTermSubstitutions(original: string, proposed: string, termMap: TermMap = DEFAULT_TERM_MAP): string[] {
  const violations: string[] = [];
  for (const [term, equivalents] of Object.entries(termMap)) {
    if (!includesWord(proposed, term) || includesWord(original, term)) continue;
    const hasLicense = equivalents.some((equivalent) => includesWord(original, equivalent));
    if (!hasLicense) violations.push(term);
  }
  return violations;
}

/** Every term/equivalent in the map, lowercased - used by V2 so a licensed substitution is
 * never also flagged as an "unsupported new entity". */
export function allTermMapWordsLowercased(termMap: TermMap = DEFAULT_TERM_MAP): Set<string> {
  const words = new Set<string>();
  for (const [term, equivalents] of Object.entries(termMap)) {
    words.add(term.toLowerCase());
    for (const equivalent of equivalents) words.add(equivalent.toLowerCase());
  }
  return words;
}
