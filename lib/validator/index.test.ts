import { describe, expect, it, vi } from "vitest";

import { runValidation } from "@/lib/validator";
import type { EntailmentJudge, FactLike } from "@/lib/validator/types";

const ORIGINAL = "Ran 14 A/B tests on onboarding screens; the winning KYC flow cut drop-off from 38% to 29%.";
const FACTS: FactLike[] = [
  { type: "metric", value: "14" },
  { type: "metric", value: "38%" },
  { type: "metric", value: "29%" },
  { type: "artefact", value: "KYC flow" },
];
const ANCHOR = { line_budget_chars: 190 };

const entailedJudge: EntailmentJudge = vi.fn().mockResolvedValue({ verdict: "entailed", unsupportedSpans: [] });
const unsupportedJudge: EntailmentJudge = vi.fn().mockResolvedValue({
  verdict: "unsupported",
  unsupportedSpans: [{ text: "shipped", reason: "not in the source or facts" }],
});

describe("runValidation - PRD 17.3 worked example", () => {
  it("fails the proposal 'Led 14 A/B experiments that shipped a new KYC flow...' (V4 and V8)", async () => {
    const result = await runValidation(
      {
        original: ORIGINAL,
        proposed: "Led 14 A/B experiments that shipped a new KYC flow onboarding screens; cut drop-off from 38% to 29%.",
        facts: FACTS,
        anchor: ANCHOR,
      },
      { judge: unsupportedJudge },
    );

    expect(result.status).toBe("block");
    const failedRules = result.violations.map((v) => v.rule);
    expect(failedRules).toContain("V4"); // "Led" > "Ran"
    expect(failedRules).toContain("V8"); // "shipped" unsupported
  });

  it("passes the regenerated proposal 'Ran 14 A/B experiments on onboarding screens...'", async () => {
    const result = await runValidation(
      {
        original: ORIGINAL,
        proposed: "Ran 14 A/B experiments on onboarding screens; the winning KYC flow cut drop-off from 38% to 29%.",
        facts: FACTS,
        anchor: ANCHOR,
      },
      { judge: entailedJudge },
    );

    expect(result.status).toBe("pass");
    expect(result.violations).toHaveLength(0);
  });
});

describe("runValidation - other statuses", () => {
  it("returns regenerate_shorter when only V7 fails", async () => {
    const result = await runValidation(
      {
        original: "Ran tests.",
        proposed: "Ran a very large number of extensive tests across many different screens and teams.",
        facts: [],
        anchor: { line_budget_chars: 20 },
      },
      { judge: entailedJudge },
    );

    expect(result.status).toBe("regenerate_shorter");
  });

  it("returns queue when another suggestion for the bullet is already open (V9), without calling the judge", async () => {
    const judge = vi.fn();
    const result = await runValidation(
      {
        original: ORIGINAL,
        proposed: "Ran 14 A/B experiments.",
        facts: FACTS,
        anchor: ANCHOR,
        hasOtherOpenSuggestionForBullet: true,
      },
      { judge },
    );

    expect(result.status).toBe("queue");
    expect(judge).not.toHaveBeenCalled();
  });

  it("returns warn (never block) for a user edit, without calling the judge", async () => {
    const judge = vi.fn();
    const result = await runValidation(
      {
        original: ORIGINAL,
        proposed: "Ran 14 A/B tests; cut drop-off by 30% overall this quarter.",
        facts: FACTS,
        anchor: ANCHOR,
        isUserEdit: true,
      },
      { judge },
    );

    expect(result.status).toBe("warn");
    expect(judge).not.toHaveBeenCalled();
  });

  it("checks V10 against the clarification answer when one is provided", async () => {
    const result = await runValidation(
      {
        original: "Did you write user stories at PayNest?",
        proposed: "Wrote user stories for the onboarding flow at PayNest.",
        facts: [],
        anchor: ANCHOR,
        clarificationAnswer: "Yes, I wrote user stories for the onboarding flow.",
      },
      { judge: unsupportedJudge },
    );

    expect(result.status).toBe("block");
    expect(result.violations.map((v) => v.rule)).toContain("V10");
  });
});
