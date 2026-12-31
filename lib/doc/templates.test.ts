import { describe, expect, it } from "vitest";

import { renderTemplateDocx } from "@/lib/doc/templates";
import { normalStyle, snapshot } from "@/lib/doc/test-helpers";
import type { ResumeContent } from "@/lib/types/resume-content";

const CONTENT: ResumeContent = {
  contact: { name: "Jordan Lee", email: "jordan@example.com", phone: "", location: "", links: [] },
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
          location: "Remote",
          start: "2022",
          end: "present",
          bullets: [{ id: "b_1", text: "Did a thing.", anchor: { paragraph: 0, runs: [0], style: "Normal", line_budget_chars: 95 } }],
        },
      ],
    },
  ],
};

describe("renderTemplateDocx", () => {
  it.each(["classic", "modern", "compact"] as const)("renders the %s template", async (template) => {
    const text = (await snapshot(await renderTemplateDocx(CONTENT, template))).map((p) => p.text).join("\n");
    expect(text).toContain("Jordan Lee");
    expect(text.toUpperCase()).toContain("EXPERIENCE");
    expect(text).toContain("Did a thing.");
  });

  it("applies font, size and margin overrides", async () => {
    const style = await normalStyle(await renderTemplateDocx(CONTENT, "modern", { fontName: "Arial", fontSizePt: 12, marginIn: 0.4 }));
    expect(style.font).toBe("Arial");
    expect(style.sizePt).toBe(12);
    expect(style.leftMarginIn).toBeCloseTo(0.4);
  });

  it("puts the entry header before its bullets", async () => {
    const texts = (await snapshot(await renderTemplateDocx(CONTENT, "classic"))).map((p) => p.text);
    const header = texts.indexOf("Analyst, Acme, Remote  2022 – present");
    expect(header).toBeGreaterThanOrEqual(0);
    expect(header).toBeLessThan(texts.indexOf("Did a thing."));
  });

  it("styles bullets as List Bullet", async () => {
    const bullet = (await snapshot(await renderTemplateDocx(CONTENT, "modern"))).find((p) => p.text === "Did a thing.")!;
    expect(bullet.style).toBe("List Bullet");
  });
});
