/** V1: every number in a proposal must already exist in the cited facts. Numbers are matched
 * after normalisation (strip thousands separators, treat "14" and "14.0" alike, treat a unit
 * suffix like "%"/"$"/"₹" as part of the token) so "1,000" and "1000" aren't a false mismatch. */

const NUMBER_RE = /[$₹€£]?\d[\d,]*(?:\.\d+)?%?/g;

export function extractNumbers(text: string): string[] {
  return [...text.matchAll(NUMBER_RE)].map((m) => m[0]);
}

export function normalizeNumber(token: string): string {
  return token.replace(/,/g, "").trim();
}

/** Numbers present in `proposed` but not normalised-matching any number in `sources` (the
 * original bullet text plus every cited fact's value). */
export function unsupportedNumbers(proposed: string, sources: string[]): string[] {
  const available = new Set(sources.flatMap(extractNumbers).map(normalizeNumber));
  const found = extractNumbers(proposed).map(normalizeNumber);
  return found.filter((n) => !available.has(n));
}
