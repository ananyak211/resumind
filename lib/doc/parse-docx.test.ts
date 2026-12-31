import { beforeAll, describe, expect, it } from "vitest";

import { DocxPackage, paragraphText } from "@/lib/doc/ooxml";
import { parseDocx } from "@/lib/doc/parse-docx";
import { sampleDocx } from "@/lib/doc/test-helpers";
import type { ParseResponse } from "@/lib/doc/types";

let result: ParseResponse;
let paragraphs: string[];

beforeAll(async () => {
  result = await parseDocx(sampleDocx());
  paragraphs = (await DocxPackage.open(sampleDocx())).paragraphs().map(paragraphText);
});

describe("parseDocx (sample resume)", () => {
  it("extracts the contact block", () => {
    expect(result.content.contact.name).toBe("Jordan Lee");
    expect(result.content.contact.email).toBe("jordan.lee@example.com");
    expect(result.content.contact.links).toEqual(["linkedin.com/in/jordanlee"]);
  });

  it("is native mode", () => {
    expect(result.mode).toBe("native");
  });

  it("keeps the original section headings and order", () => {
    expect(result.content.sections.map((s) => s.heading)).toEqual(["EXPERIENCE", "EDUCATION", "SKILLS"]);
    expect(result.content.sections.map((s) => s.order)).toEqual([1, 2, 3]);
  });

  it("classifies section kinds", () => {
    expect(result.content.sections.map((s) => s.kind)).toEqual(["experience", "education", "skills"]);
  });

  it("splits an entry header into title, org, location and dates", () => {
    const entry = result.content.sections[0].entries[0];
    expect([entry.title, entry.org, entry.location, entry.start, entry.end]).toEqual(["Senior Business Analyst", "Novostack", "Noida", "Jan 2023", "present"]);
  });

  it("falls back to a single date", () => {
    const entry = result.content.sections[0].entries[1];
    expect(entry.start).toBe("May 2024");
    expect(entry.end).toBe("");
  });

  it("anchors every bullet to the paragraph it came from", () => {
    const bullets = result.content.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets));
    expect(bullets.length).toBeGreaterThanOrEqual(5);
    for (const bullet of bullets) {
      const source = paragraphs[bullet.anchor.paragraph];
      expect(source.includes(bullet.text) || bullet.text.includes(source)).toBe(true);
      expect(bullet.anchor.line_budget_chars).toBeGreaterThan(0);
      expect(bullet.anchor.style).toBeTruthy();
    }
  });

  it("computes the line budget from page width, margins and font size", () => {
    expect(result.content.sections[0].entries[0].bullets[0].anchor.line_budget_chars).toBe(75);
  });

  it("flags low-confidence lines", () => {
    expect(result.warnings.map((w) => w.code)).toContain("unclassified_line");
  });

  it("preserves bullet order", () => {
    expect(result.content.sections[0].entries[0].bullets.map((b) => b.text)).toEqual([
      "Partnered with engineering and QA to launch a lending onboarding flow for 5 partner banks.",
      "Authored 40+ PRDs and BRDs used as the source of truth for cross-functional delivery.",
    ]);
  });
});
