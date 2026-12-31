import "server-only";

import { explainBlockedChange } from "@/lib/assistant/explain";
import { runValidation } from "@/lib/validator";
import type { AssistantOutput, AssistantProposedChange } from "@/lib/types/assistant";
import type { Anchor } from "@/lib/types/resume-content";
import type { ChatMessage } from "@/lib/types/chat";
import type { EntailmentJudge, FactLike } from "@/lib/validator/types";

export interface AssistantTurnResult {
  reply: string;
  mode: AssistantOutput["mode"];
  proposed_changes: AssistantProposedChange[];
}

export type AssistantModelCall = (params: {
  instruction: string;
  sourceFormat: "docx" | "pdf";
  bullets: { id: string; text: string }[];
  facts: (FactLike & { id: string; bullet_id: string })[];
  jobText: string | null;
  history: ChatMessage[];
  userId: string;
}) => Promise<AssistantOutput>;

/**
 * One assistant turn's actual work (M5-1..M5-5/M5-8), pulled out of the route handler so it's
 * testable without standing up an SSE stream. `onStatus` fires at each stage (M5-7: "shows a
 * short status") - the route turns those into SSE events; a test can just collect them into an
 * array. The model call and the validator-per-change loop are the same logic either way.
 */
export async function runAssistantTurn(
  params: {
    instruction: string;
    sourceFormat: "docx" | "pdf";
    bullets: { id: string; text: string; anchor: Anchor }[];
    facts: (FactLike & { id: string; bullet_id: string })[];
    jobText: string | null;
    history: ChatMessage[];
    userId: string;
  },
  callModel: AssistantModelCall,
  onStatus: (text: string) => void,
  judge?: EntailmentJudge,
): Promise<AssistantTurnResult> {
  const { instruction, sourceFormat, bullets, facts, jobText, history, userId } = params;

  onStatus("Reading your resume…");
  const output = await callModel({
    instruction,
    sourceFormat,
    bullets: bullets.map((b) => ({ id: b.id, text: b.text })),
    facts,
    jobText,
    history,
    userId,
  });

  const proposedChanges: AssistantProposedChange[] = [];
  const explanations: string[] = [];

  if (output.mode === "edits") {
    onStatus("Checking facts…");
    for (const change of output.proposed_changes) {
      const bullet = bullets.find((b) => b.id === change.bullet_id);
      if (!bullet) continue;
      const bulletFacts = facts.filter((f) => f.bullet_id === bullet.id);
      const result = await runValidation(
        { original: bullet.text, proposed: change.proposed, facts: bulletFacts, anchor: bullet.anchor },
        { userId, judge },
      );
      if (result.status === "pass") {
        proposedChanges.push({
          bullet_id: bullet.id,
          original: bullet.text,
          proposed: change.proposed,
          reason: change.reason,
          cited_fact_ids: change.cited_fact_ids,
          validation_status: "pass",
          validation_detail: null,
        });
      } else {
        const detail = explainBlockedChange(result.violations);
        explanations.push(detail);
        proposedChanges.push({
          bullet_id: bullet.id,
          original: bullet.text,
          proposed: change.proposed,
          reason: change.reason,
          cited_fact_ids: change.cited_fact_ids,
          validation_status: "block",
          validation_detail: detail,
        });
      }
    }
  }

  const reply = explanations.length > 0 ? `${output.reply}\n\n${explanations.join(" ")}` : output.reply;
  return { reply, mode: output.mode, proposed_changes: proposedChanges };
}
