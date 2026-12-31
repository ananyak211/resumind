import { describe, expect, it } from "vitest";

import { diffBulletsAgainstParent } from "@/lib/resume-versions";
import type { ResumeContent } from "@/lib/types/resume-content";

function content(bulletText: string): ResumeContent {
  return {
    contact: { name: "", email: "", phone: "", location: "", links: [] },
    sections: [
      {
        id: "sec_1",
        kind: "experience",
        heading: "Experience",
        order: 1,
        entries: [
          {
            id: "ent_1",
            title: "Analyst",
            org: "Acme",
            location: "",
            start: "2022",
            end: "present",
            bullets: [
              { id: "b_1", text: bulletText, anchor: { paragraph: 4, runs: [0], style: "List Bullet", line_budget_chars: 90 } },
            ],
          },
        ],
      },
    ],
  };
}

describe("diffBulletsAgainstParent", () => {
  it("returns no changes when there is no parent (the very first master)", () => {
    expect(diffBulletsAgainstParent(content("Did a thing."), null)).toEqual([]);
  });

  it("returns no changes when the bullet text is identical to the parent", () => {
    expect(diffBulletsAgainstParent(content("Did a thing."), content("Did a thing."))).toEqual([]);
  });

  it("returns exactly the changed bullet, with its anchor's paragraph index", () => {
    const changes = diffBulletsAgainstParent(content("Did a bigger thing."), content("Did a thing."));

    expect(changes).toEqual([{ bullet_id: "b_1", paragraph: 4, text: "Did a bigger thing." }]);
  });

  it("ignores a bullet id that's new in this version (not present in the parent)", () => {
    const current = content("Did a thing.");
    current.sections[0].entries[0].bullets.push({
      id: "b_new",
      text: "A brand new bullet.",
      anchor: { paragraph: 5, runs: [0], style: "List Bullet", line_budget_chars: 90 },
    });

    const changes = diffBulletsAgainstParent(current, content("Did a thing."));

    expect(changes).toEqual([]);
  });
});
