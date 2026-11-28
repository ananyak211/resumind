import { describe, expect, it } from "vitest";

import { warningDescription, warningLabel, warningsSummary } from "@/lib/versionWarnings";
import type { Suggestion } from "@/lib/types";

const SUGGESTIONS: Suggestion[] = [
  { bullet_id: "p2", original: "x", suggested: "y", reason: "r", supporting_requirement: "Strong Python" },
];

describe("warningLabel", () => {
  it("names the supporting requirement when the bullet is a known suggestion", () => {
    expect(warningLabel({ block_id: "p2", applied: true, message: "m" }, SUGGESTIONS)).toBe('"Strong Python"');
  });

  it("falls back to the bullet id when it isn't", () => {
    expect(warningLabel({ block_id: "p9", applied: true, message: "m" }, SUGGESTIONS)).toBe("Bullet p9");
  });
});

describe("warningDescription", () => {
  it("reads as applied for a formatting-only warning", () => {
    const text = warningDescription({ block_id: "p2", applied: true, message: "bold was flattened" }, SUGGESTIONS);
    expect(text).toBe('"Strong Python": applied, but bold was flattened');
  });

  it("reads as not applied for a skipped change", () => {
    const text = warningDescription(
      { block_id: "p2", applied: false, message: "contains a hyperlink; original text kept" },
      SUGGESTIONS,
    );
    expect(text).toBe('"Strong Python": not applied — contains a hyperlink; original text kept');
  });
});

describe("warningsSummary", () => {
  it("covers only skipped changes", () => {
    expect(warningsSummary([{ block_id: "p2", applied: false, message: "m" }])).toBe(
      "1 change couldn't be written safely and kept your original wording.",
    );
  });

  it("covers only formatting-flattened changes, pluralized", () => {
    expect(
      warningsSummary([
        { block_id: "p2", applied: true, message: "m" },
        { block_id: "p3", applied: true, message: "m" },
      ]),
    ).toBe("2 changes went in but lost some formatting, like bold or italics.");
  });

  it("covers a mix of both in one sentence", () => {
    expect(
      warningsSummary([
        { block_id: "p2", applied: false, message: "m" },
        { block_id: "p3", applied: true, message: "m" },
      ]),
    ).toBe(
      "1 change couldn't be written safely and kept your original wording; 1 change went in but lost some formatting, like bold or italics.",
    );
  });
});
