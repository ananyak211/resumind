import "server-only";

import { completeJSON } from "@/lib/llm/client";
import type { TermMap } from "@/lib/validator/term-map";
import type { FactLike } from "@/lib/validator/types";
import { rewriteOutputSchema, type RewriteOutput } from "@/lib/types/matching";

export const NO_CHANGE = "no_change";

/** P4 (PRD 17.2, M4-10/M4-11): rewrites one bullet toward one requirement, using only the
 * cited facts. `proposed === "no_change"` (rule 6 of the prompt) means the model found no
 * honest improvement - the caller drops the suggestion rather than treating it as a validator
 * failure (it never reached the validator). */
export async function rewriteBullet(params: {
  original: string;
  facts: (FactLike & { id: string })[];
  requirement: { id: string; text: string };
  termMap: TermMap;
  lineBudgetChars: number;
  userId: string;
}): Promise<RewriteOutput> {
  const { original, facts, requirement, termMap, lineBudgetChars, userId } = params;
  return completeJSON({
    promptName: "rewrite",
    promptVersion: "v1",
    variables: {
      original,
      facts: JSON.stringify(facts),
      requirement: requirement.text,
      term_map: JSON.stringify(termMap),
      line_budget_chars: String(lineBudgetChars),
    },
    schema: rewriteOutputSchema,
    schemaName: "RewriteOutput",
    role: "rewrite",
    userId,
  });
}
