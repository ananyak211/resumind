import "server-only";

import { z } from "zod";

import { completeJSON } from "@/lib/llm/client";
import type { EntailmentJudge, FactLike } from "@/lib/validator/types";

const judgeOutputSchema = z.object({
  verdict: z.enum(["entailed", "unsupported"]),
  unsupported_spans: z.array(z.object({ text: z.string(), reason: z.string() })),
});

/** The real P6 call (PRD 17.2 "Entailment judge"). Used for both V8 (a fresh AI proposal) and
 * V10 (a clarification-based draft checked against the user's own answer) - same prompt,
 * different callers pass different `original`/`facts`. */
export function makeEntailmentJudge(userId: string): EntailmentJudge {
  return async ({ original, facts, proposed }) => {
    const output = await completeJSON({
      promptName: "entailment-judge",
      promptVersion: "v1",
      variables: {
        original,
        facts: JSON.stringify(facts),
        proposed,
      },
      schema: judgeOutputSchema,
      schemaName: "EntailmentVerdict",
      role: "judge",
      userId,
    });
    return {
      verdict: output.verdict,
      unsupportedSpans: output.unsupported_spans.map((s) => ({ text: s.text, reason: s.reason })),
    };
  };
}

export async function checkV8Entailment(
  judge: EntailmentJudge,
  original: string,
  proposed: string,
  facts: FactLike[],
) {
  const result = await judge({ original, facts, proposed });
  return result.verdict === "entailed"
    ? { rule: "V8" as const, passed: true }
    : {
        rule: "V8" as const,
        passed: false,
        detail: `Unsupported: ${result.unsupportedSpans.map((s) => `"${s.text}" (${s.reason})`).join("; ")}`,
      };
}

export async function checkV10ClarificationMatchesAnswer(
  judge: EntailmentJudge,
  answer: string,
  proposed: string,
) {
  const result = await judge({ original: answer, facts: [], proposed });
  return result.verdict === "entailed"
    ? { rule: "V10" as const, passed: true }
    : {
        rule: "V10" as const,
        passed: false,
        detail: `Draft doesn't match the answer given: ${result.unsupportedSpans.map((s) => s.text).join("; ")}`,
      };
}
