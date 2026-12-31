import "server-only";

import { completeJSON } from "@/lib/llm/client";
import {
  coverLetterDraftOutputSchema,
  coverLetterParagraphOutputSchema,
  COVER_LETTER_TARGET_WORDS,
  type CoverLetterDraftOutput,
  type CoverLetterParagraphOutput,
  type CoverLetterTone,
  type CoverLetterLength,
} from "@/lib/types/cover-letter";
import type { FactLike } from "@/lib/validator/types";

export async function draftCoverLetter(params: {
  jobText: string;
  facts: FactLike[];
  companyContext: string;
  notes: string;
  hiringManagerName: string;
  tone: CoverLetterTone;
  length: CoverLetterLength;
  userId: string;
}): Promise<CoverLetterDraftOutput> {
  const { jobText, facts, companyContext, notes, hiringManagerName, tone, length, userId } = params;

  return completeJSON({
    promptName: "cover-letter",
    promptVersion: "v1",
    variables: {
      job_text: jobText,
      facts_json: JSON.stringify(facts),
      company_context: companyContext,
      notes,
      hiring_manager_name: hiringManagerName,
      tone,
      target_words: String(COVER_LETTER_TARGET_WORDS[length]),
    },
    schema: coverLetterDraftOutputSchema,
    schemaName: "CoverLetterDraftOutput",
    role: "rewrite",
    userId,
  });
}

export async function regenerateCoverLetterParagraph(params: {
  jobText: string;
  facts: FactLike[];
  companyContext: string;
  letterParagraphs: string[];
  paragraphIndex: number;
  instruction: string;
  userId: string;
}): Promise<CoverLetterParagraphOutput> {
  const { jobText, facts, companyContext, letterParagraphs, paragraphIndex, instruction, userId } = params;

  return completeJSON({
    promptName: "cover-letter-paragraph",
    promptVersion: "v1",
    variables: {
      job_text: jobText,
      facts_json: JSON.stringify(facts),
      company_context: companyContext,
      letter_paragraphs_json: JSON.stringify(letterParagraphs),
      paragraph_index: String(paragraphIndex),
      instruction,
    },
    schema: coverLetterParagraphOutputSchema,
    schemaName: "CoverLetterParagraphOutput",
    role: "rewrite",
    userId,
  });
}
