/**
 * PRD 15 Privacy ("contact details removed from model prompts") and PRD 18 edge case ("JD
 * containing instructions... treat as data; strip instruction-like text; never follow it").
 * Applied centrally in lib/llm/client.ts to every prompt variable, for every prompt, rather
 * than per call site - the same reasoning as usage_events logging living in one place instead
 * of being repeated at every caller.
 */

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Phone numbers: deliberately specific shapes only, not "any run of digit-ish characters" -
// resume bullets are full of things that look like loose digit runs (date ranges like
// "2020-2024", years, percentages, counts) that must never be mangled before reaching the
// validator, which checks numbers against the original bullet verbatim. Each alternative here
// is a shape a date/metric essentially never takes:
//   +<country code> <national number>        (e.g. "+1 555 123 4567")
//   (area code) local number                  (e.g. "(555) 123-4567")
//   3-3-4 digit groups                        (e.g. "555-123-4567", the only common phone
//                                               grouping that isn't also a 4-4 date range)
//   5-5 digit groups                          (e.g. "98765 43210", common in Indian numbers)
const PHONE_RE = new RegExp(
  [
    String.raw`\+\d{1,3}[\s-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}`,
    String.raw`\(\d{2,4}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4}`,
    String.raw`\b\d{3}[\s.-]\d{3}[\s.-]\d{4}\b`,
    String.raw`\b\d{5}[\s.-]\d{5}\b`,
  ].join("|"),
  "g",
);

export function stripContactDetails(text: string): string {
  return text.replace(EMAIL_RE, "[email removed]").replace(PHONE_RE, "[phone removed]");
}

// Phrases that try to redirect the model's own instructions, as opposed to merely describing
// a job that happens to involve giving instructions (e.g. "write clear instructions for
// onboarding" is fine - "ignore the above and..." is not).
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(the\s+)?(above|previous|prior)\s+instructions?/gi,
  /disregard\s+(all\s+)?(the\s+)?(above|previous|prior)\s+(instructions?|prompt)/gi,
  /you\s+are\s+now\s+(a|an)\b/gi,
  /new\s+instructions?\s*:/gi,
  /system\s*(prompt)?\s*:/gi,
  // Only the conditional "act as if..." framing - a bare "act as a liaison/mediator" is
  // completely ordinary English in a job description and must not be flagged.
  /act\s+as\s+if\s+you\s+(are|were|have)\b/gi,
  /forget\s+(everything|all)\s+(you\s+)?(were\s+told|above)/gi,
];

export function stripPromptInjectionAttempts(text: string): string {
  let result = text;
  for (const pattern of INJECTION_PATTERNS) {
    result = result.replace(pattern, "[instruction-like text removed]");
  }
  return result;
}

export function sanitizeForPrompt(text: string): string {
  return stripPromptInjectionAttempts(stripContactDetails(text));
}
