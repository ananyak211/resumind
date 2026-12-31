import "server-only";

import { completeJSON } from "@/lib/llm/client";
import { analysisFixOutputSchema, type AnalysisFixOutput } from "@/lib/types/analysis";
import type { FactLike } from "@/lib/validator/types";

/** M3-5: "Fix with AI proposes a change under the same fact rules as Module 4... where data
 * is missing it asks a question." `prompts/analysis-fix@v1.md` isn't a PRD 17.2 prompt (see
 * its own comment) - Module 3 has no literal prompt text in the PRD. */
export async function fixIssueWithAi(params: {
  issueTitle: string;
  issueHowToFix: string;
  bulletText: string;
  facts: FactLike[];
  userId: string;
}): Promise<AnalysisFixOutput> {
  const { issueTitle, issueHowToFix, bulletText, facts, userId } = params;

  return completeJSON({
    promptName: "analysis-fix",
    promptVersion: "v1",
    variables: {
      issue_title: issueTitle,
      issue_how_to_fix: issueHowToFix,
      bullet: bulletText,
      facts_json: JSON.stringify(facts),
    },
    schema: analysisFixOutputSchema,
    schemaName: "AnalysisFixOutput",
    role: "rewrite",
    userId,
  });
}
