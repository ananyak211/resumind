import { describe, expect, it, vi } from "vitest";

import { runAssistantTurn } from "@/lib/assistant/run-turn";
import type { Anchor } from "@/lib/types/resume-content";

const ANCHOR: Anchor = { paragraph: 0, runs: [0], style: "List Bullet", line_budget_chars: 100 };
const BULLETS = [{ id: "b1", text: "Ran 14 A/B tests on onboarding", anchor: ANCHOR }];
const FACTS = [{ id: "f1", type: "metric", value: "14", bullet_id: "b1" }];
const ENTAILED = async () => ({ verdict: "entailed" as const, unsupportedSpans: [] });

describe("runAssistantTurn", () => {
  it("streams a 'Reading your resume…' status before calling the model", async () => {
    const statuses: string[] = [];
    const callModel = vi.fn().mockResolvedValue({ reply: "Here's my answer.", mode: "answer", proposed_changes: [] });

    const result = await runAssistantTurn(
      { instruction: "What should I improve?", sourceFormat: "docx", bullets: BULLETS, facts: FACTS, jobText: null, history: [], userId: "u1" },
      callModel,
      (text) => statuses.push(text),
    );

    expect(statuses).toEqual(["Reading your resume…"]);
    expect(result).toEqual({ reply: "Here's my answer.", mode: "answer", proposed_changes: [] });
  });

  it("adds a 'Checking facts…' status and validates every proposed edit (M5-4)", async () => {
    const statuses: string[] = [];
    const callModel = vi.fn().mockResolvedValue({
      reply: "Here's a change.",
      mode: "edits",
      proposed_changes: [{ bullet_id: "b1", proposed: "Ran 14 A/B experiments on onboarding", cited_fact_ids: ["f1"], reason: "matches JD term" }],
    });

    const result = await runAssistantTurn(
      { instruction: "Use the JD's term", sourceFormat: "docx", bullets: BULLETS, facts: FACTS, jobText: null, history: [], userId: "u1" },
      callModel,
      (text) => statuses.push(text),
      ENTAILED,
    );

    expect(statuses).toEqual(["Reading your resume…", "Checking facts…"]);
    expect(result.proposed_changes).toHaveLength(1);
    expect(result.proposed_changes[0].validation_status).toBe("pass");
  });

  it("blocks a fabricated edit and appends a deterministic explanation to the reply (M5-4)", async () => {
    const callModel = vi.fn().mockResolvedValue({
      reply: "Here's a change.",
      mode: "edits",
      proposed_changes: [{ bullet_id: "b1", proposed: "Ran 30 A/B tests on onboarding", cited_fact_ids: [], reason: "x" }],
    });

    const result = await runAssistantTurn(
      { instruction: "add more impact", sourceFormat: "docx", bullets: BULLETS, facts: FACTS, jobText: null, history: [], userId: "u1" },
      callModel,
      () => {},
      ENTAILED,
    );

    expect(result.proposed_changes[0].validation_status).toBe("block");
    expect(result.reply).toContain("isn't in your resume");
  });

  it("drops a change whose bullet_id doesn't match any real bullet", async () => {
    const callModel = vi.fn().mockResolvedValue({
      reply: "Here's a change.",
      mode: "edits",
      proposed_changes: [{ bullet_id: "unknown", proposed: "x", cited_fact_ids: [], reason: "x" }],
    });

    const result = await runAssistantTurn(
      { instruction: "x", sourceFormat: "docx", bullets: BULLETS, facts: FACTS, jobText: null, history: [], userId: "u1" },
      callModel,
      () => {},
    );

    expect(result.proposed_changes).toHaveLength(0);
  });
});
