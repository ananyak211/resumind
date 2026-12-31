import { describe, expect, it, vi } from "vitest";

import { matchRequirement, type MatchBullet, type MatchFact } from "@/lib/matching/match";

const BULLETS: MatchBullet[] = [
  { id: "b1", text: "Ran 14 A/B tests on the checkout flow" },
  { id: "b2", text: "Wrote internal documentation for onboarding" },
];
const FACTS: MatchFact[] = [{ id: "f1", bullet_id: "b1", type: "metric", value: "14" }];

describe("matchRequirement", () => {
  it("is Met via keyword when the JD's term has a licensed equivalent in the resume (PRD acceptance example)", async () => {
    const result = await matchRequirement({
      requirement: { id: "r1", text: "Experience running A/B experiments", keywords: ["A/B experiments"] },
      bullets: BULLETS,
      facts: FACTS,
      userId: "u1",
    });
    expect(result.status).toBe("met");
    expect(result.matched_via).toBe("keyword");
    expect(result.evidence_bullet_ids).toEqual(["b1"]);
  });

  it("falls through to the embedder when no keyword matches, and reports Met on high similarity", async () => {
    const embedder = vi.fn().mockResolvedValue([
      [1, 0, 0], // requirement vector
      [0.99, 0.01, 0], // b1: near-identical
      [0, 1, 0], // b2: unrelated
    ]);
    const result = await matchRequirement({
      requirement: { id: "r2", text: "Something not in the resume text", keywords: [] },
      bullets: BULLETS,
      facts: FACTS,
      embedder,
      userId: "u1",
    });
    expect(result.status).toBe("met");
    expect(result.matched_via).toBe("embedding");
    expect(result.evidence_bullet_ids).toEqual(["b1"]);
  });

  it("calls the LLM judge only for the ambiguous middle band, and maps fact ids back to bullet ids", async () => {
    const embedder = vi.fn().mockResolvedValue([
      [1, 0],
      [0.6, 0.8], // mid-range similarity -> ambiguous
      [0, 1],
    ]);
    const judge = vi.fn().mockResolvedValue({ verdict: "partial", fact_ids: ["f1"] });
    const result = await matchRequirement({
      requirement: { id: "r3", text: "Some ambiguous requirement", keywords: [] },
      bullets: BULLETS,
      facts: FACTS,
      embedder,
      judge,
      userId: "u1",
    });
    expect(judge).toHaveBeenCalledOnce();
    expect(result.status).toBe("partial");
    expect(result.matched_via).toBe("llm");
    expect(result.evidence_bullet_ids).toEqual(["b1"]);
  });

  it("is Missing without calling the LLM when similarity is clearly low", async () => {
    const embedder = vi.fn().mockResolvedValue([
      [1, 0],
      [0, 1],
      [0, 1],
    ]);
    const judge = vi.fn();
    const result = await matchRequirement({
      requirement: { id: "r4", text: "Totally unrelated requirement", keywords: [] },
      bullets: BULLETS,
      facts: FACTS,
      embedder,
      judge,
      userId: "u1",
    });
    expect(result.status).toBe("missing");
    expect(judge).not.toHaveBeenCalled();
  });

  it("is Missing with no embedder and no keyword hit (no network configured)", async () => {
    const result = await matchRequirement({
      requirement: { id: "r5", text: "Kubernetes orchestration", keywords: ["Kubernetes"] },
      bullets: BULLETS,
      facts: FACTS,
      userId: "u1",
    });
    expect(result.status).toBe("missing");
  });
});
