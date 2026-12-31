import { checkV8Entailment } from "@/lib/validator/judge";
import { checkV1Numbers, checkV2Entities, checkV5InflationWords } from "@/lib/validator/rules";
import { extractProperNouns } from "@/lib/validator/entities";
import { DEFAULT_TERM_MAP, type TermMap } from "@/lib/validator/term-map";
import type { EntailmentJudge, FactLike, RuleCheck } from "@/lib/validator/types";

/**
 * M6-4: "every claim cites facts; validator applies; company facts only from the JD or the
 * user's notes". A cover letter is free-form prose, not one anchored bullet, so V3/V4/V6/V7/V9
 * (title locks, verb tiers, term-map substitution, line budget, one-open-per-bullet) don't
 * apply - only V1/V2/V5/V8 do, run against the whole letter body at once with `original` left
 * empty (there's no "before" text a cover letter is edited from).
 */
export function companyEntityAllowList(jdText: string, userNotes: string): string[] {
  return [...new Set([...extractProperNouns(jdText), ...extractProperNouns(userNotes)])];
}

export interface CoverLetterValidationResult {
  status: "pass" | "block";
  rules: RuleCheck[];
  violations: RuleCheck[];
}

export async function validateCoverLetter(params: {
  body: string;
  resumeFacts: FactLike[];
  companyEntities: string[];
  termMap?: TermMap;
  judge: EntailmentJudge;
}): Promise<CoverLetterValidationResult> {
  const { body, resumeFacts, companyEntities, termMap = DEFAULT_TERM_MAP, judge } = params;

  const allowedEntityFacts: FactLike[] = [...resumeFacts, ...companyEntities.map((value) => ({ type: "company", value }))];

  const rules: RuleCheck[] = [
    checkV1Numbers("", body, resumeFacts),
    checkV2Entities("", body, allowedEntityFacts, termMap),
    checkV5InflationWords(body, resumeFacts),
    await checkV8Entailment(judge, "", body, resumeFacts),
  ];

  const violations = rules.filter((r) => !r.passed);
  return { status: violations.length === 0 ? "pass" : "block", rules, violations };
}
