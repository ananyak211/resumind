import { describe, expect, it } from "vitest";

import { filterDefendYourResumeToRealBullets, filterQuestionsToCitedFacts, sanitizeGapPrepItem } from "@/lib/interview-prep/guards";

describe("filterQuestionsToCitedFacts (PRD 13 acceptance: every talking point links to a fact)", () => {
  it("keeps a talking point whose fact_id is real", () => {
    const result = filterQuestionsToCitedFacts(
      [{ type: "behavioural", question: "Tell me about a time...", talking_points: [{ text: "Ran 14 A/B tests", fact_id: "f1" }] }],
      new Set(["f1"]),
    );
    expect(result).toHaveLength(1);
    expect(result[0].talking_points).toHaveLength(1);
  });

  it("drops a talking point whose fact_id was invented", () => {
    const result = filterQuestionsToCitedFacts(
      [{ type: "behavioural", question: "Tell me about a time...", talking_points: [{ text: "Invented claim", fact_id: "unknown" }] }],
      new Set(["f1"]),
    );
    expect(result).toHaveLength(0);
  });

  it("drops the whole question when every talking point is filtered out", () => {
    const result = filterQuestionsToCitedFacts(
      [{ type: "motivation", question: "Why this role?", talking_points: [{ text: "x", fact_id: "unknown" }] }],
      new Set(["f1"]),
    );
    expect(result).toEqual([]);
  });
});

describe("filterDefendYourResumeToRealBullets (M10-4)", () => {
  it("keeps an entry for a real bullet and fills in its text", () => {
    const result = filterDefendYourResumeToRealBullets(
      [{ bullet_id: "b1", follow_up_questions: ["How did you measure that?"] }],
      [{ id: "b1", text: "Ran 14 A/B tests" }],
    );
    expect(result).toEqual([{ bullet_id: "b1", bullet_text: "Ran 14 A/B tests", follow_up_questions: ["How did you measure that?"] }]);
  });

  it("drops an entry for a bullet that doesn't exist", () => {
    const result = filterDefendYourResumeToRealBullets([{ bullet_id: "unknown", follow_up_questions: ["x"] }], [{ id: "b1", text: "Ran 14 A/B tests" }]);
    expect(result).toEqual([]);
  });
});

describe("sanitizeGapPrepItem (PRD 13 acceptance: never suggest claiming experience not had)", () => {
  it("leaves an honest, non-claiming answer untouched", () => {
    const item = { requirement: "Kubernetes", status: "missing" as const, how_to_discuss: "This is a gap - I'd mention my Docker experience and willingness to learn Kubernetes." };
    expect(sanitizeGapPrepItem(item).how_to_discuss).toBe(item.how_to_discuss);
  });

  it("replaces an answer that reads like a first-person claim of having done it", () => {
    const item = { requirement: "Kubernetes", status: "missing" as const, how_to_discuss: "I have managed Kubernetes clusters in production for years." };
    const sanitized = sanitizeGapPrepItem(item);
    expect(sanitized.how_to_discuss).not.toBe(item.how_to_discuss);
    expect(sanitized.how_to_discuss.toLowerCase()).toContain("isn't something you've done");
  });
});
