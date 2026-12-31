import "server-only";

import { completeJSON } from "@/lib/llm/client";
import type { FactLike } from "@/lib/validator/types";
import { borderlineMatchSchema, type BorderlineMatch } from "@/lib/types/matching";

/** P3 (PRD 17.2, 17.1 step 4): the LLM fallback for a requirement that normalisation and
 * embedding similarity leave ambiguous. Never called for a requirement a keyword/term-map hit
 * already decided (M4-9) - only for the genuinely borderline remainder. */
export async function judgeBorderlineMatch(
  requirementText: string,
  facts: (FactLike & { id: string })[],
  userId: string,
): Promise<BorderlineMatch> {
  return completeJSON({
    promptName: "borderline-match",
    promptVersion: "v1",
    variables: { requirement: requirementText, facts: JSON.stringify(facts) },
    schema: borderlineMatchSchema,
    schemaName: "BorderlineMatch",
    role: "rewrite",
    userId,
  });
}
