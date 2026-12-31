import { describe, expect, it } from "vitest";

import { applyChangesToTree, decisionCounts, initialDecisions, locationFor, resolvedChanges } from "@/lib/suggestions";
import type { ResumeTree, Suggestion } from "@/lib/types";

const SUGGESTIONS: Suggestion[] = [
  { bullet_id: "p2", original: "Built billing APIs.", suggested: "Built billing APIs in Python.", reason: "Names Python.", supporting_requirement: "Strong Python" },
  { bullet_id: "p3", original: "Worked on reporting.", suggested: "Built reporting tools.", reason: "Clarifies ownership.", supporting_requirement: "Reporting" },
];

function tree(): ResumeTree {
  return {
    warnings: [],
    sections: [
      {
        id: "sec-1",
        type: "experience",
        heading: null,
        detected_by: "style",
        confidence: 1,
        needs_review: false,
        review_reasons: [],
        blocks: [],
        roles: [
          {
            id: "role-1",
            header: [{ id: "p1", kind: "role_heading", text: "Engineer, Acme" }],
            bullets: [
              { id: "p2", kind: "bullet", text: "Built billing APIs." },
              { id: "p3", kind: "bullet", text: "Worked on reporting." },
            ],
          },
        ],
      },
    ],
  };
}

describe("initialDecisions", () => {
  it("starts every suggestion as pending", () => {
    expect(initialDecisions(SUGGESTIONS)).toEqual({
      p2: { status: "pending" },
      p3: { status: "pending" },
    });
  });
});

describe("resolvedChanges", () => {
  it("omits pending and rejected bullets", () => {
    const decisions = { p2: { status: "pending" as const }, p3: { status: "rejected" as const } };

    expect(resolvedChanges(SUGGESTIONS, decisions)).toEqual({});
  });

  it("uses the AI text with author ai for accepted bullets", () => {
    const decisions = { p2: { status: "accepted" as const } };

    expect(resolvedChanges(SUGGESTIONS, decisions)).toEqual({
      p2: { text: "Built billing APIs in Python.", author: "ai" },
    });
  });

  it("uses the typed text with author user for edited bullets", () => {
    const decisions = { p3: { status: "edited" as const, text: "Shipped the weekly reporting dashboard." } };

    expect(resolvedChanges(SUGGESTIONS, decisions)).toEqual({
      p3: { text: "Shipped the weekly reporting dashboard.", author: "user" },
    });
  });
});

describe("decisionCounts", () => {
  it("tallies every suggestion by status", () => {
    const decisions = { p2: { status: "accepted" as const }, p3: { status: "edited" as const, text: "x" } };

    expect(decisionCounts(SUGGESTIONS, decisions)).toEqual({ pending: 0, accepted: 1, edited: 1, rejected: 0 });
  });

  it("counts an undecided bullet as pending", () => {
    expect(decisionCounts(SUGGESTIONS, {})).toEqual({ pending: 2, accepted: 0, edited: 0, rejected: 0 });
  });
});

describe("applyChangesToTree", () => {
  it("replaces only the text of changed bullets, everywhere else untouched", () => {
    const changes = resolvedChanges(SUGGESTIONS, {
      p2: { status: "accepted" },
      p3: { status: "edited", text: "Shipped the weekly reporting dashboard." },
    });

    const result = applyChangesToTree(tree(), changes);

    const bullets = result.sections[0].roles[0].bullets;
    expect(bullets.map((b) => b.text)).toEqual([
      "Built billing APIs in Python.",
      "Shipped the weekly reporting dashboard.",
    ]);
    expect(result.sections[0].roles[0].header[0].text).toBe("Engineer, Acme"); // untouched
  });

  it("is a no-op when nothing is resolved", () => {
    const original = tree();

    const result = applyChangesToTree(original, {});

    expect(result).toEqual(original);
    expect(result).not.toBe(original); // still a fresh object, not the same reference
  });
});

describe("locationFor", () => {
  it("names the section and role for a bullet under a role", () => {
    expect(locationFor(tree(), "p2")).toBe("Experience — Engineer, Acme");
  });

  it("prefers the section's own heading text over the generic type label", () => {
    const withHeading: ResumeTree = {
      ...tree(),
      sections: [{ ...tree().sections[0], heading: { id: "h1", kind: "section_heading", text: "Work History" } }],
    };

    expect(locationFor(withHeading, "p2")).toBe("Work History — Engineer, Acme");
  });

  it("names just the section when the bullet isn't under a role", () => {
    const withSkills: ResumeTree = {
      warnings: [],
      sections: [
        {
          id: "sec-2",
          type: "skills",
          heading: null,
          detected_by: "style",
          confidence: 1,
          needs_review: false,
          review_reasons: [],
          roles: [],
          blocks: [{ id: "p9", kind: "text", text: "Go, Kubernetes" }],
        },
      ],
    };

    expect(locationFor(withSkills, "p9")).toBe("Skills");
  });

  it("returns null for a bullet id that isn't in the tree", () => {
    expect(locationFor(tree(), "missing")).toBeNull();
  });
});
