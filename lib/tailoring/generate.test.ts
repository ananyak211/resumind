import { describe, expect, it, vi } from "vitest";

import { generateSuggestion } from "@/lib/tailoring/generate";
import { DEFAULT_TERM_MAP } from "@/lib/validator/term-map";
import type { Anchor } from "@/lib/types/resume-content";

const ANCHOR: Anchor = { paragraph: 0, runs: [0], style: "List Bullet", line_budget_chars: 120 };
const BULLET = { id: "b1", text: "Ran 14 A/B tests on onboarding screens", anchor: ANCHOR };
const FACTS = [{ id: "f1", type: "metric", value: "14", bullet_id: "b1" }];
const REQUIREMENT = { id: "r1", text: "Experience running A/B experiments" };

describe("generateSuggestion", () => {
  it("returns null when V9 says another suggestion is already open on this bullet", async () => {
    const rewriter = vi.fn();
    const result = await generateSuggestion({
      requirement: REQUIREMENT,
      requirementIds: ["r1"],
      bullet: BULLET,
      facts: FACTS,
      termMap: DEFAULT_TERM_MAP,
      userId: "u1",
      rewriter,
      hasOtherOpenSuggestionForBullet: true,
    });
    expect(result).toBeNull();
    expect(rewriter).not.toHaveBeenCalled();
  });

  it("returns null and never validates when the model returns no_change (rule 6)", async () => {
    const rewriter = vi.fn().mockResolvedValue({ proposed: "no_change", cited_fact_ids: [], requirement_ids: [], reason: "" });
    const result = await generateSuggestion({
      requirement: REQUIREMENT,
      requirementIds: ["r1"],
      bullet: BULLET,
      facts: FACTS,
      termMap: DEFAULT_TERM_MAP,
      userId: "u1",
      rewriter,
    });
    expect(result).toBeNull();
  });

  it("returns the suggestion when the first rewrite already passes", async () => {
    const rewriter = vi.fn().mockResolvedValue({
      proposed: "Ran 14 A/B experiments on onboarding screens",
      cited_fact_ids: ["f1"],
      requirement_ids: ["r1"],
      reason: "Matches the JD's term for the same activity",
    });
    const judge = vi.fn().mockResolvedValue({ verdict: "entailed", unsupportedSpans: [] });
    const result = await generateSuggestion({
      requirement: REQUIREMENT,
      requirementIds: ["r1"],
      bullet: BULLET,
      facts: FACTS,
      termMap: DEFAULT_TERM_MAP,
      userId: "u1",
      rewriter,
      judge,
    });
    expect(rewriter).toHaveBeenCalledOnce();
    expect(result?.proposed_text).toBe("Ran 14 A/B experiments on onboarding screens");
    expect(result?.validation.status).toBe("pass");
  });

  it("regenerates once when the first attempt fails V4/V8 (PRD 17.3 worked example), then passes", async () => {
    const rewriter = vi
      .fn()
      .mockResolvedValueOnce({
        proposed: "Led 14 A/B experiments that shipped a new KYC flow for onboarding",
        cited_fact_ids: ["f1"],
        requirement_ids: ["r1"],
        reason: "Highlights ownership",
      })
      .mockResolvedValueOnce({
        proposed: "Ran 14 A/B experiments on onboarding screens; the winning flow cut drop-off",
        cited_fact_ids: ["f1"],
        requirement_ids: ["r1"],
        reason: "Uses the JD's term for the same activity",
      });
    const judge = vi
      .fn()
      .mockResolvedValueOnce({ verdict: "unsupported", unsupportedSpans: [{ text: "shipped", reason: "not in facts" }] })
      .mockResolvedValueOnce({ verdict: "entailed", unsupportedSpans: [] });

    const result = await generateSuggestion({
      requirement: REQUIREMENT,
      requirementIds: ["r1"],
      bullet: BULLET,
      facts: FACTS,
      termMap: DEFAULT_TERM_MAP,
      userId: "u1",
      rewriter,
      judge,
    });

    expect(rewriter).toHaveBeenCalledTimes(2);
    expect(result).not.toBeNull();
    expect(result?.proposed_text).toContain("Ran 14 A/B experiments");
  });

  it("drops the suggestion when the regenerated attempt still fails", async () => {
    const rewriter = vi.fn().mockResolvedValue({
      proposed: "Led 14 A/B experiments that shipped a new KYC flow",
      cited_fact_ids: ["f1"],
      requirement_ids: ["r1"],
      reason: "x",
    });
    const judge = vi.fn().mockResolvedValue({ verdict: "unsupported", unsupportedSpans: [{ text: "shipped", reason: "not in facts" }] });

    const result = await generateSuggestion({
      requirement: REQUIREMENT,
      requirementIds: ["r1"],
      bullet: BULLET,
      facts: FACTS,
      termMap: DEFAULT_TERM_MAP,
      userId: "u1",
      rewriter,
      judge,
    });

    expect(rewriter).toHaveBeenCalledTimes(2);
    expect(result).toBeNull();
  });
});
