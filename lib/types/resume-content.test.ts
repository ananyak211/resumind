import { describe, expect, it } from "vitest";

import { resumeContentSchema } from "@/lib/types/resume-content";

describe("resumeContentSchema", () => {
  it("parses the exact example from PRD 16.4", () => {
    const example = {
      contact: { name: "", email: "", phone: "", location: "", links: [] },
      sections: [
        {
          id: "sec_1",
          kind: "experience",
          heading: "EXPERIENCE",
          order: 2,
          entries: [
            {
              id: "ent_1",
              title: "Product Analyst",
              org: "PayNest",
              location: "Bengaluru",
              start: "2023-07",
              end: "present",
              bullets: [
                {
                  id: "b_1",
                  text: "Ran 14 A/B tests on onboarding screens; the winning KYC flow cut drop-off from 38% to 29%.",
                  anchor: { paragraph: 14, runs: [0, 2], style: "List Bullet", line_budget_chars: 190 },
                },
              ],
            },
          ],
        },
      ],
    };

    const result = resumeContentSchema.parse(example);

    expect(result.sections[0].entries[0].bullets[0].anchor.line_budget_chars).toBe(190);
  });

  it("rejects a bullet missing its anchor - export can't locate text to edit without one", () => {
    const missingAnchor = {
      contact: { name: "", email: "", phone: "", location: "", links: [] },
      sections: [
        {
          id: "sec_1",
          kind: "skills",
          heading: "SKILLS",
          order: 1,
          entries: [
            {
              id: "ent_1",
              title: "",
              org: "",
              location: "",
              start: "",
              end: "",
              bullets: [{ id: "b_1", text: "Python, SQL" }],
            },
          ],
        },
      ],
    };

    expect(() => resumeContentSchema.parse(missingAnchor)).toThrow();
  });

  it("rejects extra runs that aren't numbers - a run index must be an array position", () => {
    const badAnchor = {
      contact: { name: "", email: "", phone: "", location: "", links: [] },
      sections: [
        {
          id: "sec_1",
          kind: "experience",
          heading: "EXPERIENCE",
          order: 1,
          entries: [
            {
              id: "ent_1",
              title: "Engineer",
              org: "Acme",
              location: "",
              start: "2020-01",
              end: "present",
              bullets: [
                {
                  id: "b_1",
                  text: "Did a thing.",
                  anchor: { paragraph: 1, runs: ["zero"], style: "Normal", line_budget_chars: 100 },
                },
              ],
            },
          ],
        },
      ],
    };

    expect(() => resumeContentSchema.parse(badAnchor)).toThrow();
  });
});
