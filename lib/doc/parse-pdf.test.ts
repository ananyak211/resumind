import { beforeAll, describe, expect, it } from "vitest";

import { isGlyphMarker, parsePdf } from "@/lib/doc/parse-pdf";
import { samplePdf } from "@/lib/doc/test-helpers";
import type { ParseResponse } from "@/lib/doc/types";

let result: ParseResponse;

beforeAll(async () => {
  result = await parsePdf(samplePdf());
});

describe("parsePdf (sample resume rendered to PDF)", () => {
  it("is template mode", () => {
    expect(result.mode).toBe("template");
  });

  it("extracts the contact block", () => {
    expect(result.content.contact.name).toBe("Jordan Lee");
    expect(result.content.contact.email).toBe("jordan.lee@example.com");
    expect(result.content.contact.links).toEqual(["linkedin.com/in/jordanlee"]);
  });

  it("keeps headings and order", () => {
    expect(result.content.sections.map((s) => s.heading)).toEqual(["EXPERIENCE", "EDUCATION", "SKILLS"]);
  });

  it("rejoins a bullet that wrapped onto a second line", () => {
    expect(result.content.sections[0].entries[0].bullets[0].text).toBe(
      "Partnered with engineering and QA to launch a lending onboarding flow for 5 partner banks.",
    );
  });

  it("keeps two bullets that share a text block apart", () => {
    const bullets = result.content.sections[0].entries[0].bullets;
    expect(bullets).toHaveLength(2);
    expect(bullets[1].text).toBe("Authored 40+ PRDs and BRDs used as the source of truth for cross-functional delivery.");
  });

  it("splits an entry header", () => {
    const entry = result.content.sections[0].entries[0];
    expect([entry.title, entry.org, entry.location, entry.start, entry.end]).toEqual(["Senior Business Analyst", "Novostack", "Noida", "Jan 2023", "present"]);
  });

  it("gives every bullet a synthetic anchor", () => {
    const bullets = result.content.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets));
    expect(bullets.length).toBeGreaterThanOrEqual(4);
    for (const bullet of bullets) {
      expect(bullet.anchor.line_budget_chars).toBeGreaterThan(0);
      expect(bullet.anchor.style).toBe("Normal");
    }
  });
});

describe("isGlyphMarker", () => {
  it("accepts bullet glyphs, including Private Use Area symbols", () => {
    expect(isGlyphMarker("•")).toBe(true);
    expect(isGlyphMarker("")).toBe(true);
  });

  it("rejects real text", () => {
    expect(isGlyphMarker("A")).toBe(false);
    expect(isGlyphMarker("•••")).toBe(false);
  });
});
