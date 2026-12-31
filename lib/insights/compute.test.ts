import { describe, expect, it } from "vitest";

import {
  computeFunnel,
  computeMedianDaysToFirstResponse,
  computeMostMissingRequirements,
  computeResponseRateByGroup,
  computeWeeklyActivity,
  coverageBand,
  generateCoverageInsight,
  hasEnoughApplicationsForInsights,
  hasResponded,
} from "@/lib/insights/compute";
import type { ApplicationStatus } from "@/lib/types/enums";

describe("computeFunnel (M11-1)", () => {
  it("counts each stage and reaching-through for later stages", () => {
    const applications = [{ status: "applied" as const }, { status: "screening" as const }, { status: "interviewing" as const }, { status: "offer" as const }];
    const funnel = computeFunnel(applications);
    expect(funnel.find((f) => f.status === "applied")?.count).toBe(4);
    expect(funnel.find((f) => f.status === "screening")?.count).toBe(3);
    expect(funnel.find((f) => f.status === "interviewing")?.count).toBe(2);
    expect(funnel.find((f) => f.status === "offer")?.count).toBe(1);
  });

  it("computes conversion rate relative to Applied", () => {
    const applications = [{ status: "applied" as const }, { status: "applied" as const }, { status: "offer" as const }, { status: "offer" as const }];
    const funnel = computeFunnel(applications);
    expect(funnel.find((f) => f.status === "offer")?.conversion_rate).toBe(50);
  });

  it("excludes Saved and Withdrawn from the Applied count", () => {
    const applications = [{ status: "saved" as const }, { status: "withdrawn" as const }, { status: "applied" as const }];
    const funnel = computeFunnel(applications);
    expect(funnel.find((f) => f.status === "applied")?.count).toBe(1);
  });

  it("returns 0% conversion without dividing by zero when there are no applications", () => {
    const funnel = computeFunnel([]);
    expect(funnel.every((f) => f.conversion_rate === 0)).toBe(true);
  });
});

describe("hasResponded", () => {
  it("counts screening/interviewing/offer/rejected as responses", () => {
    for (const status of ["screening", "interviewing", "offer", "rejected"] as ApplicationStatus[]) {
      expect(hasResponded(status)).toBe(true);
    }
  });

  it("doesn't count saved/applied/withdrawn as responses", () => {
    for (const status of ["saved", "applied", "withdrawn"] as ApplicationStatus[]) {
      expect(hasResponded(status)).toBe(false);
    }
  });
});

describe("computeResponseRateByGroup (M11-2/M11-3, acceptance: no insight under 10 per group)", () => {
  it("returns null response_rate for a group under 10 applications", () => {
    const items = [{ status: "applied" as ApplicationStatus }, { status: "screening" as ApplicationStatus }];
    const result = computeResponseRateByGroup(items, () => "role-a");
    expect(result[0].response_rate).toBeNull();
    expect(result[0].total).toBe(2);
  });

  it("computes a real rate once a group reaches 10", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ status: (i < 6 ? "screening" : "applied") as ApplicationStatus }));
    const result = computeResponseRateByGroup(items, () => "role-a");
    expect(result[0].response_rate).toBe(60);
  });

  it("excludes items whose groupOf returns null", () => {
    const items = [{ status: "applied" as ApplicationStatus }];
    const result = computeResponseRateByGroup(items, () => null);
    expect(result).toEqual([]);
  });
});

describe("coverageBand (M11-3)", () => {
  it("buckets correctly at the boundaries", () => {
    expect(coverageBand(49)).toBe("<50%");
    expect(coverageBand(50)).toBe("50-74%");
    expect(coverageBand(74)).toBe("50-74%");
    expect(coverageBand(75)).toBe("≥75%");
    expect(coverageBand(100)).toBe("≥75%");
  });
});

describe("computeWeeklyActivity (M11-4)", () => {
  it("groups applications into ISO weeks and sorts chronologically", () => {
    const result = computeWeeklyActivity(["2026-01-05T00:00:00Z", "2026-01-06T00:00:00Z", "2026-01-20T00:00:00Z"]);
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].week <= result[result.length - 1].week).toBe(true);
    expect(result.reduce((sum, w) => sum + w.count, 0)).toBe(3);
  });
});

describe("computeMedianDaysToFirstResponse (M11-4)", () => {
  it("computes the median across applications with a response", () => {
    const applications = [
      { id: "a1", created_at: "2026-01-01T00:00:00Z" },
      { id: "a2", created_at: "2026-01-01T00:00:00Z" },
      { id: "a3", created_at: "2026-01-01T00:00:00Z" },
    ];
    const responses = new Map([
      ["a1", "2026-01-03T00:00:00Z"], // 2 days
      ["a2", "2026-01-05T00:00:00Z"], // 4 days
      ["a3", "2026-01-11T00:00:00Z"], // 10 days
    ]);
    expect(computeMedianDaysToFirstResponse(applications, responses)).toBe(4);
  });

  it("returns null when nothing has a response yet", () => {
    expect(computeMedianDaysToFirstResponse([{ id: "a1", created_at: "2026-01-01T00:00:00Z" }], new Map())).toBeNull();
  });
});

describe("computeMostMissingRequirements (M11-5)", () => {
  it("ranks by frequency and caps at the given limit", () => {
    const result = computeMostMissingRequirements(["SQL", "SQL", "Kubernetes", "SQL", "Python"], 2);
    expect(result).toEqual([
      { requirement: "SQL", count: 3 },
      { requirement: "Kubernetes", count: 1 },
    ]);
  });
});

describe("hasEnoughApplicationsForInsights (M11-7)", () => {
  it("is false under 5, true at 5+", () => {
    expect(hasEnoughApplicationsForInsights(4)).toBe(false);
    expect(hasEnoughApplicationsForInsights(5)).toBe(true);
  });
});

describe("generateCoverageInsight (M11-6, PRD's own worked example)", () => {
  it("produces the PRD's example phrasing when high coverage gets 2x the replies", () => {
    const bands = [
      { group: "<50%", responded: 10, total: 40, response_rate: 25 },
      { group: "≥75%", responded: 20, total: 40, response_rate: 50 },
    ];
    expect(generateCoverageInsight(bands)).toBe("Applications at 75%+ coverage got replies 2× as often as applications under 50% coverage.");
  });

  it("returns null when either band hasn't reached 10 applications", () => {
    const bands = [
      { group: "<50%", responded: 1, total: 2, response_rate: null },
      { group: "≥75%", responded: 20, total: 40, response_rate: 50 },
    ];
    expect(generateCoverageInsight(bands)).toBeNull();
  });

  it("returns null when high coverage doesn't actually do better", () => {
    const bands = [
      { group: "<50%", responded: 20, total: 40, response_rate: 50 },
      { group: "≥75%", responded: 20, total: 40, response_rate: 50 },
    ];
    expect(generateCoverageInsight(bands)).toBeNull();
  });
});
