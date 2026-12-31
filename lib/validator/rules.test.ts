import { describe, expect, it } from "vitest";

import {
  checkV1Numbers,
  checkV2Entities,
  checkV3TitlesAndDatesLocked,
  checkV4VerbTier,
  checkV5InflationWords,
  checkV6TermMap,
  checkV7LineBudget,
  checkV9OneOpenPerBullet,
  checkV11UserEditWarnings,
} from "@/lib/validator/rules";
import type { FactLike } from "@/lib/validator/types";

const ORIGINAL = "Ran 14 A/B tests on onboarding screens; the winning KYC flow cut drop-off from 38% to 29%.";
const FACTS: FactLike[] = [
  { type: "metric", value: "14" },
  { type: "metric", value: "38%" },
  { type: "metric", value: "29%" },
  { type: "artefact", value: "KYC flow" },
];

describe("V1 numbers", () => {
  it("passes when every number in the proposal is in the original or facts", () => {
    const result = checkV1Numbers(ORIGINAL, "Ran 14 A/B experiments; cut drop-off from 38% to 29%.", FACTS);
    expect(result.passed).toBe(true);
  });

  it("fails on a number absent from both", () => {
    const result = checkV1Numbers(ORIGINAL, "Ran 20 A/B experiments.", FACTS);
    expect(result.passed).toBe(false);
  });

  it("treats '1,000' and '1000' as the same number", () => {
    const result = checkV1Numbers("Reached 1,000 users.", "Reached 1000 users.", []);
    expect(result.passed).toBe(true);
  });
});

describe("V2 entities", () => {
  it("passes when no new proper noun is introduced", () => {
    const result = checkV2Entities(ORIGINAL, "Ran 14 A/B experiments on onboarding screens.", FACTS);
    expect(result.passed).toBe(true);
  });

  it("fails on an invented tool name", () => {
    const result = checkV2Entities(ORIGINAL, "Ran 14 A/B tests using Optimizely.", FACTS);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain("Optimizely");
  });

  it("does not flag a term-map equivalent as a new entity", () => {
    const result = checkV2Entities("Wrote 5 PRDs.", "Wrote 5 PRDs for the launch.", []);
    expect(result.passed).toBe(true);
  });
});

describe("V3 titles and dates locked", () => {
  it("passes when unchanged", () => {
    expect(checkV3TitlesAndDatesLocked("Product Analyst", "Product Analyst").passed).toBe(true);
  });

  it("fails on any change, however small", () => {
    expect(checkV3TitlesAndDatesLocked("Product Analyst", "Senior Product Analyst").passed).toBe(false);
  });
});

describe("V4 verb tier", () => {
  it("passes when the verb tier is unchanged", () => {
    expect(checkV4VerbTier("Ran 14 A/B tests...", "Ran 14 A/B experiments...").passed).toBe(true);
  });

  it("fails when the verb escalates tiers (the PRD worked example: Ran -> Led)", () => {
    const result = checkV4VerbTier(ORIGINAL, "Led 14 A/B experiments that shipped a new KYC flow.");
    expect(result.passed).toBe(false);
  });

  it("does not block on an unrecognised verb", () => {
    expect(checkV4VerbTier("Shepherded the rollout.", "Facilitated the rollout.").passed).toBe(true);
  });
});

describe("V5 inflation words", () => {
  it("fails on an inflation word with no fact behind it", () => {
    const result = checkV5InflationWords("Spearheaded a comprehensive overhaul.", []);
    expect(result.passed).toBe(false);
    expect(result.detail).toContain("spearheaded");
  });

  it("passes when the word is actually backed by a fact", () => {
    const result = checkV5InflationWords(
      "Led a seamless migration.",
      [{ type: "outcome", value: "seamless migration with zero downtime" }],
    );
    expect(result.passed).toBe(true);
  });
});

describe("V6 term map", () => {
  it("allows a licensed substitution (A/B tests -> A/B experiments)", () => {
    expect(checkV6TermMap("Ran 14 A/B tests.", "Ran 14 A/B experiments.").passed).toBe(true);
  });

  it("allows customer interviews -> user research", () => {
    expect(checkV6TermMap("Ran 10 customer interviews.", "Ran 10 user research sessions.").passed).toBe(true);
  });

  it("blocks a JD term with no licensed basis in the original", () => {
    const result = checkV6TermMap("Managed a small team.", "Ran 10 user research sessions.");
    expect(result.passed).toBe(false);
    expect(result.detail).toContain("user research");
  });
});

describe("V7 line budget", () => {
  it("passes when the proposal fits the same number of lines as the original", () => {
    const result = checkV7LineBudget("Ran 14 A/B tests.", "Ran 14 A/B experiments.", { line_budget_chars: 50 });
    expect(result.passed).toBe(true);
  });

  it("fails when the proposal needs more lines than the original", () => {
    const original = "Ran tests."; // 1 line at budget 20
    const proposed = "Ran a very large number of extensive tests across many different screens."; // needs 4+ lines
    const result = checkV7LineBudget(original, proposed, { line_budget_chars: 20 });
    expect(result.passed).toBe(false);
  });
});

describe("V9 one open suggestion per bullet", () => {
  it("passes when nothing else is open for this bullet", () => {
    expect(checkV9OneOpenPerBullet(false).passed).toBe(true);
  });

  it("fails (queues) when another suggestion for the same bullet is already open", () => {
    expect(checkV9OneOpenPerBullet(true).passed).toBe(false);
  });
});

describe("V11 user edit warnings", () => {
  it("never blocks, even when it finds a new number", () => {
    const result = checkV11UserEditWarnings(ORIGINAL, "Ran 14 A/B tests; cut drop-off by 30% overall.", FACTS);
    expect(result.passed).toBe(true);
    expect(result.detail).toContain("30%");
  });

  it("has no detail when nothing new was introduced", () => {
    const result = checkV11UserEditWarnings(ORIGINAL, "Ran 14 A/B tests on onboarding screens.", FACTS);
    expect(result.passed).toBe(true);
    expect(result.detail).toBeUndefined();
  });
});
