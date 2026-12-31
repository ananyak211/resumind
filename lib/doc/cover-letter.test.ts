import { describe, expect, it } from "vitest";

import { masterFont, renderCoverLetterDocx } from "@/lib/doc/cover-letter";
import { buildDocx } from "@/lib/doc/builder";
import { normalStyle, snapshot } from "@/lib/doc/test-helpers";

const BASE = { contactName: "Jordan Lee", contactLine: "jordan@example.com | +1 555-0100" };

describe("renderCoverLetterDocx", () => {
  it("turns inline HTML into bold and italic runs", async () => {
    const docx = await renderCoverLetterDocx({ ...BASE, bodyParagraphs: ["I led <strong>14 experiments</strong> that were <em>very</em> successful."] });
    const paragraph = (await snapshot(docx)).find((p) => p.text.startsWith("I led"))!;
    const run = (text: string) => paragraph.runs.find((r) => r.text === text)!;
    expect(run("14 experiments").bold).toBe(true);
    expect(run("I led ").bold).toBe(false);
    expect(paragraph.text).toBe("I led 14 experiments that were very successful.");
  });

  it("includes the header and body text", async () => {
    const docx = await renderCoverLetterDocx({ ...BASE, bodyParagraphs: ["Dear Hiring Manager,", "I'm excited to apply for this role."] });
    const text = (await snapshot(docx)).map((p) => p.text).join("\n");
    for (const expected of ["Jordan Lee", "jordan@example.com | +1 555-0100", "Dear Hiring Manager,", "I'm excited to apply for this role."]) {
      expect(text).toContain(expected);
    }
  });

  it("applies font, size and margin overrides", async () => {
    const style = await normalStyle(await renderCoverLetterDocx({ ...BASE, bodyParagraphs: ["Hi."], fontName: "Georgia", fontSizePt: 12, marginIn: 0.5 }));
    expect(style).toEqual({ font: "Georgia", sizePt: 12, leftMarginIn: 0.5 });
  });

  it("skips blank paragraphs", async () => {
    const texts = (await snapshot(await renderCoverLetterDocx({ ...BASE, bodyParagraphs: ["First.", "", "   ", "Last."] }))).map((p) => p.text);
    expect(texts).toContain("First.");
    expect(texts).toContain("Last.");
    expect(texts.filter((t) => t.trim() === "")).toHaveLength(1);
  });
});

describe("masterFont", () => {
  it("reads the Normal style's font name and size", async () => {
    const docx = await buildDocx({ fontName: "Georgia", fontSizePt: 13, marginIn: 1, paragraphs: [] });
    expect(await masterFont(docx)).toEqual({ name: "Georgia", sizePt: 13 });
  });

  it("returns nulls for something that isn't a DOCX", async () => {
    expect(await masterFont(new TextEncoder().encode("not a docx"))).toEqual({ name: null, sizePt: null });
  });
});
