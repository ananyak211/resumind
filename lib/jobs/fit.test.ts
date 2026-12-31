import { describe, expect, it } from "vitest";

import { computeFitReport } from "@/lib/jobs/fit";

const BULLETS = [
  { id: "b1", text: "Ran 14 A/B tests on the checkout flow" },
  { id: "b2", text: "Wrote internal documentation for onboarding" },
];
const FACTS = [{ id: "f1", bullet_id: "b1", type: "metric", value: "14" }];

describe("computeFitReport (M8-2/M8-3)", () => {
  it("scores 100 and lists the met requirement when everything is covered by keyword match", async () => {
    const report = await computeFitReport({
      requirements: [{ id: "r1", text: "Experience with A/B experiments", keywords: ["A/B experiments"], importance: "must" }],
      bullets: BULLETS,
      facts: FACTS,
      userId: "u1",
    });
    expect(report.fit_score).toBe(100);
    expect(report.top_met).toEqual([{ requirement: "Experience with A/B experiments", evidence: "Ran 14 A/B tests on the checkout flow" }]);
    expect(report.top_missing).toBeNull();
  });

  it("reports the first Missing requirement when nothing matches and there's no embedder", async () => {
    const report = await computeFitReport({
      requirements: [{ id: "r1", text: "Kubernetes orchestration", keywords: ["Kubernetes"], importance: "must" }],
      bullets: BULLETS,
      facts: FACTS,
      userId: "u1",
    });
    expect(report.fit_score).toBe(0);
    expect(report.top_missing).toBe("Kubernetes orchestration");
    expect(report.top_met).toEqual([]);
  });

  it("caps top_met at 3 even when more requirements are met", async () => {
    const requirements = Array.from({ length: 5 }, (_, i) => ({
      id: `r${i}`,
      text: "A/B experiments",
      keywords: ["A/B experiments"],
      importance: "must" as const,
    }));
    const report = await computeFitReport({ requirements, bullets: BULLETS, facts: FACTS, userId: "u1" });
    expect(report.top_met).toHaveLength(3);
  });

  it("weighs must over nice, same as coverageScore", async () => {
    const report = await computeFitReport({
      requirements: [
        { id: "r1", text: "A/B experiments", keywords: ["A/B experiments"], importance: "must" },
        { id: "r2", text: "Kubernetes", keywords: ["Kubernetes"], importance: "nice" },
      ],
      bullets: BULLETS,
      facts: FACTS,
      userId: "u1",
    });
    // must (2) met + nice (1) missing -> 2/3 = 67%
    expect(report.fit_score).toBe(67);
  });
});
