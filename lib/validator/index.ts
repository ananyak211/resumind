import { checkV8Entailment, checkV10ClarificationMatchesAnswer, makeEntailmentJudge } from "@/lib/validator/judge";
import {
  checkV1Numbers,
  checkV2Entities,
  checkV4VerbTier,
  checkV5InflationWords,
  checkV6TermMap,
  checkV7LineBudget,
  checkV9OneOpenPerBullet,
  checkV11UserEditWarnings,
} from "@/lib/validator/rules";
import { DEFAULT_TERM_MAP } from "@/lib/validator/term-map";
import type { EntailmentJudge, RuleCheck, ValidationInput, ValidationResult } from "@/lib/validator/types";

export * from "@/lib/validator/types";
export * from "@/lib/validator/rules";
export * from "@/lib/validator/entities";
export * from "@/lib/validator/number";
export * from "@/lib/validator/lexicon";
export { DEFAULT_TERM_MAP, disallowedTermSubstitutions } from "@/lib/validator/term-map";
export { makeEntailmentJudge } from "@/lib/validator/judge";
export { companyEntityAllowList, validateCoverLetter } from "@/lib/validator/cover-letter";

/**
 * Runs every applicable rule (PRD 17.3) and reduces them to one status:
 * - "block" if any of V1-V6, V8 fail (a blocking AI-output rule)
 * - "regenerate_shorter" if only V7 fails and nothing else does (so the caller tries one
 *   regenerate pass, per the "On failure" column, instead of dropping the suggestion outright)
 * - "queue" if V9 fails (another suggestion for this bullet is already open)
 * - "warn" for a user edit (V11 never blocks)
 * - "pass" otherwise
 *
 * `judge` defaults to the real P6 call; tests inject a fake one so V8/V10 don't need network.
 */
export async function runValidation(
  input: ValidationInput,
  options: { judge?: EntailmentJudge; userId?: string } = {},
): Promise<ValidationResult> {
  const termMap = input.termMap ?? DEFAULT_TERM_MAP;

  if (input.isUserEdit) {
    const rule = checkV11UserEditWarnings(input.original, input.proposed, input.facts, termMap);
    return { status: "warn", rules: [rule], violations: [] };
  }

  if (input.hasOtherOpenSuggestionForBullet) {
    const rule = checkV9OneOpenPerBullet(true);
    return { status: "queue", rules: [rule], violations: [rule] };
  }

  const judge = options.judge ?? makeEntailmentJudge(options.userId ?? "system");

  const rules: RuleCheck[] = [
    checkV1Numbers(input.original, input.proposed, input.facts),
    checkV2Entities(input.original, input.proposed, input.facts, termMap),
    checkV4VerbTier(input.original, input.proposed),
    checkV5InflationWords(input.proposed, input.facts),
    checkV6TermMap(input.original, input.proposed, termMap),
    checkV7LineBudget(input.original, input.proposed, input.anchor),
    await checkV8Entailment(judge, input.original, input.proposed, input.facts),
  ];

  if (input.clarificationAnswer !== undefined) {
    rules.push(await checkV10ClarificationMatchesAnswer(judge, input.clarificationAnswer, input.proposed));
  }

  const blocking = rules.filter((r) => !r.passed && r.rule !== "V7");
  const onlyLineBudgetFailed = blocking.length === 0 && rules.some((r) => r.rule === "V7" && !r.passed);

  const status = blocking.length > 0 ? "block" : onlyLineBudgetFailed ? "regenerate_shorter" : "pass";
  const violations = rules.filter((r) => !r.passed);

  return { status, rules, violations };
}
