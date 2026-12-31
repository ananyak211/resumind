import { describe, expect, it } from "vitest";

import { parseInlineRuns } from "@/lib/doc/richtext";

describe("parseInlineRuns", () => {
  it("returns one plain run for plain text", () => {
    expect(parseInlineRuns("Just text.")).toEqual([{ text: "Just text.", bold: false, italic: false }]);
  });

  it("marks <strong> and <b> as bold", () => {
    expect(parseInlineRuns("<strong>Bold</strong>")).toEqual([{ text: "Bold", bold: true, italic: false }]);
    expect(parseInlineRuns("<b>Bold</b>")).toEqual([{ text: "Bold", bold: true, italic: false }]);
  });

  it("marks <em> and <i> as italic", () => {
    expect(parseInlineRuns("<em>Lean</em>")).toEqual([{ text: "Lean", bold: false, italic: true }]);
    expect(parseInlineRuns("<i>Lean</i>")).toEqual([{ text: "Lean", bold: false, italic: true }]);
  });

  it("handles nesting", () => {
    expect(parseInlineRuns("<strong><em>Both</em></strong>")).toEqual([{ text: "Both", bold: true, italic: true }]);
  });

  it("decodes entities exactly once", () => {
    expect(parseInlineRuns("Tom &amp; Jerry&#x27;s resume").map((r) => r.text).join("")).toBe("Tom & Jerry's resume");
    expect(parseInlineRuns("&amp;lt;").map((r) => r.text).join("")).toBe("&lt;");
  });

  it("returns nothing for empty input", () => {
    expect(parseInlineRuns("")).toEqual([]);
  });

  it("keeps text inside unknown tags", () => {
    expect(parseInlineRuns("<span>Hello</span> <u>there</u>").map((r) => r.text).join("")).toBe("Hello there");
  });
});
