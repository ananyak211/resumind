import { describe, expect, it } from "vitest";

import { diffVersionAgainstBase } from "@/lib/versions/diff";
import type { ResumeContent } from "@/lib/types/resume-content";

function content(bullets: { id: string; text: string }[]): ResumeContent {
  return {
    contact: { name: "A", email: "", phone: "", location: "", links: [] },
    sections: [
      {
        id: "s1",
        kind: "experience",
        heading: "Experience",
        order: 0,
        entries: [
          {
            id: "e1",
            title: "Engineer",
            org: "Acme",
            location: "",
            start: "",
            end: "",
            bullets: bullets.map((b) => ({ id: b.id, text: b.text, anchor: { paragraph: 0, runs: [0], style: "", line_budget_chars: 100 } })),
          },
        ],
      },
    ],
  };
}

describe("diffVersionAgainstBase", () => {
  it("returns nothing when no bullet changed - the no-op finalize/export round trip", () => {
    const base = content([{ id: "b1", text: "Ran 14 A/B tests" }]);
    const version = content([{ id: "b1", text: "Ran 14 A/B tests" }]);
    expect(diffVersionAgainstBase(base, version)).toEqual([]);
  });

  it("returns exactly the changed bullets, and nothing else (PRD 7.7)", () => {
    const base = content([
      { id: "b1", text: "Ran 14 A/B tests" },
      { id: "b2", text: "Wrote documentation" },
    ]);
    const version = content([
      { id: "b1", text: "Ran 14 A/B experiments on checkout" },
      { id: "b2", text: "Wrote documentation" },
    ]);
    expect(diffVersionAgainstBase(base, version)).toEqual([
      { bulletId: "b1", original: "Ran 14 A/B tests", proposed: "Ran 14 A/B experiments on checkout" },
    ]);
  });

  it("ignores a bullet that exists only in the version (no base counterpart)", () => {
    const base = content([{ id: "b1", text: "Ran 14 A/B tests" }]);
    const version = content([
      { id: "b1", text: "Ran 14 A/B tests" },
      { id: "b2", text: "A brand new bullet" },
    ]);
    expect(diffVersionAgainstBase(base, version)).toEqual([]);
  });
});
