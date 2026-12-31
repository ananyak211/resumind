import "server-only";

import { completeJSON } from "@/lib/llm/client";
import { clarifyingQuestionOutputSchema, type ClarifyingQuestionOutput } from "@/lib/types/matching";

/** P5 (PRD 17.2, M4-19): one yes/no question for a Missing or Partial requirement, anchored to
 * one of the candidate's roles. Never asked when there's already evidence (M4-9/M4-22). */
export async function writeClarifyingQuestion(
  requirementText: string,
  roles: string[],
  userId: string,
): Promise<ClarifyingQuestionOutput> {
  return completeJSON({
    promptName: "clarifying-question",
    promptVersion: "v1",
    variables: { requirement: requirementText, roles: JSON.stringify(roles) },
    schema: clarifyingQuestionOutputSchema,
    schemaName: "ClarifyingQuestionOutput",
    role: "rewrite",
    userId,
  });
}
