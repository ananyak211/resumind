import "server-only";

import { completeJSON } from "@/lib/llm/client";
import {
  gapPrepOutputSchema,
  interviewQuestionsOutputSchema,
  practiceFeedbackOutputSchema,
  type GapPrepOutput,
  type InterviewQuestionsOutput,
  type PracticeFeedbackOutput,
} from "@/lib/types/interview-prep";
import type { FactLike } from "@/lib/validator/types";

export async function generateInterviewQuestions(params: {
  jobText: string;
  facts: (FactLike & { id: string })[];
  bullets: { id: string; text: string }[];
  userId: string;
}): Promise<InterviewQuestionsOutput> {
  return completeJSON({
    promptName: "interview-questions",
    promptVersion: "v1",
    variables: { job_text: params.jobText, facts_json: JSON.stringify(params.facts), bullets_json: JSON.stringify(params.bullets) },
    schema: interviewQuestionsOutputSchema,
    schemaName: "InterviewQuestionsOutput",
    role: "rewrite",
    userId: params.userId,
  });
}

export async function generateGapPrep(params: {
  requirements: { requirement: string; status: "missing" | "partial" }[];
  facts: (FactLike & { id: string })[];
  userId: string;
}): Promise<GapPrepOutput> {
  return completeJSON({
    promptName: "gap-prep",
    promptVersion: "v1",
    variables: { requirements_json: JSON.stringify(params.requirements), facts_json: JSON.stringify(params.facts) },
    schema: gapPrepOutputSchema,
    schemaName: "GapPrepOutput",
    role: "rewrite",
    userId: params.userId,
  });
}

export async function generatePracticeFeedback(params: { question: string; answer: string; userId: string }): Promise<PracticeFeedbackOutput> {
  return completeJSON({
    promptName: "practice-feedback",
    promptVersion: "v1",
    variables: { question: params.question, answer: params.answer },
    schema: practiceFeedbackOutputSchema,
    schemaName: "PracticeFeedbackOutput",
    role: "rewrite",
    userId: params.userId,
  });
}
