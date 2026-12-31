import { afterEach, describe, expect, it, vi } from "vitest";

import { extractFacts } from "@/lib/llm/fact-extraction";
import type { ResumeContent } from "@/lib/types/resume-content";

vi.mock("@/lib/llm/client", () => ({ completeJSON: vi.fn() }));

const { completeJSON } = await import("@/lib/llm/client");

afterEach(() => {
  vi.resetAllMocks();
});

const CONTENT: ResumeContent = {
  contact: { name: "Jordan Lee", email: "", phone: "", location: "", links: [] },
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
            {
              id: "b_1",
              text: "Ran 14 A/B tests.",
              anchor: { paragraph: 0, runs: [0], style: "List Bullet", line_budget_chars: 90 },
            },
          ],
        },
      ],
    },
  ],
};

describe("extractFacts", () => {
  it("returns an empty list without calling the model when there are no bullets", async () => {
    const empty: ResumeContent = { contact: CONTENT.contact, sections: [] };

    const result = await extractFacts(empty, "user-1");

    expect(result).toEqual([]);
    expect(completeJSON).not.toHaveBeenCalled();
  });

  it("maps the model's facts into rows ready for the facts table", async () => {
    vi.mocked(completeJSON).mockResolvedValue({
      facts: [{ bullet_id: "b_1", type: "metric", value: "14", unit: null, verb_tier: 3 }],
    });

    const result = await extractFacts(CONTENT, "user-1");

    expect(result).toEqual([{ bullet_id: "b_1", type: "metric", value: "14", unit: null, verb_tier: 3, source: "parsed" }]);
  });

  it("drops a fact whose bullet_id the model invented", async () => {
    vi.mocked(completeJSON).mockResolvedValue({
      facts: [
        { bullet_id: "b_1", type: "metric", value: "14" },
        { bullet_id: "b_does_not_exist", type: "metric", value: "99" },
      ],
    });

    const result = await extractFacts(CONTENT, "user-1");

    expect(result).toHaveLength(1);
    expect(result[0].bullet_id).toBe("b_1");
  });

  it("passes every bullet's id and text to the prompt, not the whole content tree", async () => {
    vi.mocked(completeJSON).mockResolvedValue({ facts: [] });

    await extractFacts(CONTENT, "user-1");

    const call = vi.mocked(completeJSON).mock.calls[0][0];
    expect(call.promptName).toBe("fact-extraction");
    expect(call.promptVersion).toBe("v1");
    expect(JSON.parse(call.variables.bullets_json)).toEqual([{ id: "b_1", text: "Ran 14 A/B tests." }]);
  });
});
