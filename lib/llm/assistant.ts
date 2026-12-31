import "server-only";

import { completeJSON } from "@/lib/llm/client";
import { assistantOutputSchema, type AssistantOutput } from "@/lib/types/assistant";
import type { ChatMessage } from "@/lib/types/chat";

export async function runAssistant(params: {
  instruction: string;
  sourceFormat: "docx" | "pdf";
  bullets: { id: string; text: string }[];
  facts: { id: string; type: string; value: string | null; bullet_id: string }[];
  jobText: string | null;
  history: ChatMessage[];
  userId: string;
}): Promise<AssistantOutput> {
  const { instruction, sourceFormat, bullets, facts, jobText, history, userId } = params;

  return completeJSON({
    promptName: "assistant",
    promptVersion: "v1",
    variables: {
      source_format: sourceFormat,
      bullets_json: JSON.stringify(bullets),
      facts_json: JSON.stringify(facts),
      job_text: jobText ?? "",
      history_json: JSON.stringify(history.slice(-10).map((m) => ({ role: m.role, content: m.content }))),
      instruction,
    },
    schema: assistantOutputSchema,
    schemaName: "AssistantOutput",
    role: "rewrite",
    userId,
  });
}
