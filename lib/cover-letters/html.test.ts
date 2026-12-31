import { describe, expect, it } from "vitest";

import { joinParagraphsHtml, splitParagraphsHtml, stripHtml, textToParagraphHtml } from "@/lib/cover-letters/html";

describe("textToParagraphHtml", () => {
  it("wraps plain text in a <p> and escapes HTML-significant characters", () => {
    expect(textToParagraphHtml("Tom & Jerry <wow>")).toBe("<p>Tom &amp; Jerry &lt;wow&gt;</p>");
  });
});

describe("splitParagraphsHtml / joinParagraphsHtml", () => {
  it("round-trips multiple paragraphs", () => {
    const html = "<p>First.</p><p>Second with <strong>bold</strong>.</p>";
    const paragraphs = splitParagraphsHtml(html);
    expect(paragraphs).toEqual(["First.", "Second with <strong>bold</strong>."]);
    expect(joinParagraphsHtml(paragraphs)).toBe(html);
  });

  it("treats content with no <p> tags as one paragraph (legacy plain-text letters)", () => {
    expect(splitParagraphsHtml("Just plain text")).toEqual(["Just plain text"]);
  });

  it("returns an empty array for empty content", () => {
    expect(splitParagraphsHtml("")).toEqual([]);
  });
});

describe("stripHtml", () => {
  it("removes tags but keeps the text", () => {
    expect(stripHtml("I led <strong>14 experiments</strong>.")).toBe("I led 14 experiments.");
  });
});
