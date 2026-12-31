import { findInflationWords, verbTierOf } from "@/lib/validator/lexicon";
import { normalizeNumber, unsupportedNumbers } from "@/lib/validator/number";
import { allTermMapWordsLowercased, disallowedTermSubstitutions, DEFAULT_TERM_MAP, type TermMap } from "@/lib/validator/term-map";
import { unsupportedEntities } from "@/lib/validator/entities";
import type { AnchorLike, FactLike, RuleCheck } from "@/lib/validator/types";

/** V1: every number exists in cited facts (or the original bullet itself). */
export function checkV1Numbers(original: string, proposed: string, facts: FactLike[]): RuleCheck {
  const sources = [original, ...facts.map((f) => f.value ?? "")];
  const bad = unsupportedNumbers(proposed, sources);
  return bad.length === 0
    ? { rule: "V1", passed: true }
    : { rule: "V1", passed: false, detail: `Number(s) not in cited facts: ${bad.join(", ")}` };
}

/** V2: no new employer, product, tool, certification or proper noun. */
export function checkV2Entities(original: string, proposed: string, facts: FactLike[], termMap: TermMap = DEFAULT_TERM_MAP): RuleCheck {
  const factValues = facts.map((f) => f.value).filter((v): v is string => Boolean(v));
  const bad = unsupportedEntities(proposed, original, factValues, allTermMapWordsLowercased(termMap));
  return bad.length === 0
    ? { rule: "V2", passed: true }
    : { rule: "V2", passed: false, detail: `New entity not in the ledger: ${bad.join(", ")}` };
}

/** V3: titles and dates never change. Caller passes the two title/date strings to compare -
 * there's nothing to extract here since titles/dates live in Entry fields, not bullet text. */
export function checkV3TitlesAndDatesLocked(originalField: string, proposedField: string): RuleCheck {
  return originalField === proposedField
    ? { rule: "V3", passed: true }
    : { rule: "V3", passed: false, detail: `Changed from "${originalField}" to "${proposedField}"` };
}

/** V4: verb tier not higher than the original's. Unrecognised verbs never block - only a
 * *known* escalation (e.g. "Ran" tier 3 -> "Led" tier 4) does. */
export function checkV4VerbTier(original: string, proposed: string): RuleCheck {
  const originalTier = verbTierOf(original);
  const proposedTier = verbTierOf(proposed);
  if (originalTier === null || proposedTier === null) return { rule: "V4", passed: true };
  return proposedTier <= originalTier
    ? { rule: "V4", passed: true }
    : { rule: "V4", passed: false, detail: `Verb tier escalated from ${originalTier} to ${proposedTier}` };
}

/** V5: no inflation words without a fact backing them. */
export function checkV5InflationWords(proposed: string, facts: FactLike[]): RuleCheck {
  const found = findInflationWords(proposed);
  const factText = facts.map((f) => f.value ?? "").join(" ").toLowerCase();
  const unbacked = found.filter((word) => !factText.includes(word));
  return unbacked.length === 0
    ? { rule: "V5", passed: true }
    : { rule: "V5", passed: false, detail: `Inflation word(s) without a fact: ${unbacked.join(", ")}` };
}

/** V6: JD terms only through allowed equivalents. */
export function checkV6TermMap(original: string, proposed: string, termMap: TermMap = DEFAULT_TERM_MAP): RuleCheck {
  const bad = disallowedTermSubstitutions(original, proposed, termMap);
  return bad.length === 0
    ? { rule: "V6", passed: true }
    : { rule: "V6", passed: false, detail: `Term(s) introduced without a licensed equivalent: ${bad.join(", ")}` };
}

/** V7: length within the bullet's line budget - on failure the caller regenerates shorter
 * rather than treating it as an unconditional block (PRD 17.3's "On failure" column). */
export function checkV7LineBudget(original: string, proposed: string, anchor: AnchorLike): RuleCheck {
  const budget = anchor.line_budget_chars;
  const originalLines = Math.ceil(original.length / budget);
  const proposedLines = Math.ceil(proposed.length / budget);
  return proposedLines <= originalLines
    ? { rule: "V7", passed: true }
    : { rule: "V7", passed: false, detail: `Needs ${proposedLines} lines, budget is ${originalLines}` };
}

/** V9: at most one open suggestion per bullet - queued, not blocked, when another is open. */
export function checkV9OneOpenPerBullet(hasOtherOpenSuggestionForBullet: boolean): RuleCheck {
  return !hasOtherOpenSuggestionForBullet
    ? { rule: "V9", passed: true }
    : { rule: "V9", passed: false, detail: "Another suggestion for this bullet is still open" };
}

/** V11: a user's own edit may introduce a new number or entity - warn, but still allow it
 * (PRD M4's "a user edit that adds a new number ... the user may keep it"). Reuses V1/V2's
 * checks purely to produce the warning text; never returns a blocking failure. */
export function checkV11UserEditWarnings(original: string, edited: string, facts: FactLike[], termMap: TermMap = DEFAULT_TERM_MAP): RuleCheck {
  const numberIssue = checkV1Numbers(original, edited, facts);
  const entityIssue = checkV2Entities(original, edited, facts, termMap);
  const details = [numberIssue.detail, entityIssue.detail].filter(Boolean);
  return details.length === 0
    ? { rule: "V11", passed: true }
    : { rule: "V11", passed: true, detail: `Not in your resume, kept anyway: ${details.join("; ")}` };
}

export { normalizeNumber };
