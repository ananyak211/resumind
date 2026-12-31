import { describe, expect, it } from "vitest";

import { evaluateUsageLimits, HOURLY_AI_ACTION_LIMIT } from "@/lib/llm/usage-limits";

const NOW = new Date("2026-03-15T12:00:00Z");

describe("evaluateUsageLimits", () => {
  it("allows a user well under both limits", () => {
    expect(evaluateUsageLimits(5, 50, NOW, 300)).toEqual({ blocked: false });
  });

  it("blocks on the hourly limit (PRD 15: 30 AI actions per hour)", () => {
    const result = evaluateUsageLimits(HOURLY_AI_ACTION_LIMIT, 10, NOW, 300);
    expect(result).toEqual({ blocked: true, reason: "hourly", resetAt: new Date(NOW.getTime() + 60 * 60 * 1000) });
  });

  it("allows exactly one under the hourly limit", () => {
    expect(evaluateUsageLimits(HOURLY_AI_ACTION_LIMIT - 1, 10, NOW, 300)).toEqual({ blocked: false });
  });

  it("blocks on the monthly limit with a reset date of the 1st of next month", () => {
    const result = evaluateUsageLimits(5, 300, NOW, 300);
    expect(result.blocked).toBe(true);
    if (result.blocked) {
      expect(result.reason).toBe("monthly");
      expect(result.resetAt.toISOString()).toBe("2026-04-01T00:00:00.000Z");
    }
  });

  it("rolls the reset date into next year when blocked in December", () => {
    const result = evaluateUsageLimits(0, 300, new Date("2026-12-20T00:00:00Z"), 300);
    expect(result.blocked).toBe(true);
    if (result.blocked) expect(result.resetAt.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("checks hourly before monthly when both are exceeded", () => {
    const result = evaluateUsageLimits(HOURLY_AI_ACTION_LIMIT, 300, NOW, 300);
    expect(result.blocked).toBe(true);
    if (result.blocked) expect(result.reason).toBe("hourly");
  });
});
