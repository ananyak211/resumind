import "server-only";

import { completeJSON } from "@/lib/llm/client";
import { jobAnalysisSchema, type JobAnalysis } from "@/lib/types/matching";

/** P2 (PRD 17.2, M4-2/M4-4): structures a pasted job description into title, company,
 * location, seniority and must/nice requirements with keywords. The JD is untrusted data -
 * the prompt itself wraps it in <job_description> tags and instructs the model to ignore any
 * instructions inside it (PRD 18 edge case). */
export async function analyzeJobDescription(jdText: string, userId: string): Promise<JobAnalysis> {
  return completeJSON({
    promptName: "jd-analysis",
    promptVersion: "v1",
    variables: { jd_text: jdText },
    schema: jobAnalysisSchema,
    schemaName: "JobAnalysis",
    role: "rewrite",
    userId,
  });
}
