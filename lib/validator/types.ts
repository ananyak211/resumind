export interface FactLike {
  type: string;
  value: string | null;
}

export interface AnchorLike {
  line_budget_chars: number;
}

export interface RuleCheck {
  rule: string;
  passed: boolean;
  detail?: string;
}

export type ValidationStatus = "pass" | "block" | "regenerate_shorter" | "queue" | "warn";

export interface ValidationResult {
  status: ValidationStatus;
  rules: RuleCheck[];
  violations: RuleCheck[];
}

/** Everything a single validation pass needs (PRD 17.3). `hasOtherOpenSuggestionForBullet`
 * drives V9; `isUserEdit` switches V1-V8 (AI output) off and V11 (user edits) on - the two
 * rule sets are mutually exclusive per PRD's own table. */
export interface ValidationInput {
  original: string;
  proposed: string;
  facts: FactLike[];
  anchor: AnchorLike;
  termMap?: Record<string, string[]>;
  hasOtherOpenSuggestionForBullet?: boolean;
  isUserEdit?: boolean;
  /** For V10 only: the clarification answer the proposed text must match. */
  clarificationAnswer?: string;
}

/** Injected so V8/V10's P6 call is mockable in tests without hitting the network - the same
 * pattern this codebase uses everywhere else an LLM call needs to be unit-testable. */
export type EntailmentJudge = (params: { original: string; facts: FactLike[]; proposed: string }) => Promise<{
  verdict: "entailed" | "unsupported";
  unsupportedSpans: { text: string; reason: string }[];
}>;
