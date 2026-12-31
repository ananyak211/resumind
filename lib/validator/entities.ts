/** V2: no new employer, product, tool, certification or proper noun. A capitalised token (or
 * run of them) in `proposed` that doesn't already appear in the original bullet, the cited
 * facts, or the term map's allowed equivalents, is flagged. Heuristic, not a real NER model -
 * good enough to catch an invented tool/company name, which is what V2 exists for. */

const PROPER_NOUN_RUN_RE = /\b[A-Z][A-Za-z0-9+.#]*(?:\s[A-Z][A-Za-z0-9+.#]*)*\b/g;

// Words that are capitalised for grammar, not because they name something - excluded so e.g.
// a sentence-initial "Led" isn't flagged as a new entity.
const COMMON_WORDS = new Set([
  "I", "A", "The", "Led", "Ran", "Built", "Wrote", "Did", "Owned", "Helped", "Assisted",
  "Supported", "Contributed", "Headed", "Drove", "Created", "Developed", "Managed",
]);

export function extractProperNouns(text: string): string[] {
  return [...text.matchAll(PROPER_NOUN_RUN_RE)].map((m) => m[0]).filter((w) => !COMMON_WORDS.has(w));
}

/** Like extractProperNouns, but also drops a run starting at index 0 - the sentence-initial
 * word is capitalised for grammar, not because it names something, true regardless of which
 * verb it happens to be. Used only for the *proposed* side: a rewrite's own first word should
 * never be flagged as a new entity just for starting the sentence. The original's extraction
 * (used to build what's "known") keeps every run, including a true sentence-initial entity. */
function extractProperNounsIgnoringSentenceStart(text: string): string[] {
  return [...text.matchAll(PROPER_NOUN_RUN_RE)]
    .filter((m) => m.index !== 0)
    .map((m) => m[0])
    .filter((w) => !COMMON_WORDS.has(w));
}

/** A multi-word run like "Reduced API" (two adjacent capitalised words) is one match from the
 * regex above - so registering only the joined phrase as known would lose "API" on its own,
 * and a proposal that reuses just "API" would be wrongly flagged as a new entity. Each
 * individual word of a run counts as known too. */
function withIndividualWords(entities: string[]): string[] {
  return entities.flatMap((entity) => (entity.includes(" ") ? [entity, ...entity.split(" ")] : [entity]));
}

export function unsupportedEntities(
  proposed: string,
  original: string,
  factValues: string[],
  allowedTerms: Set<string>,
): string[] {
  const known = new Set(
    withIndividualWords([...extractProperNouns(original), ...factValues]).map((s) => s.toLowerCase()),
  );
  const proposedEntities = extractProperNounsIgnoringSentenceStart(proposed);

  return proposedEntities.filter((entity) => {
    const lowered = entity.toLowerCase();
    if (known.has(lowered)) return false;
    if (allowedTerms.has(lowered)) return false;
    return true;
  });
}
