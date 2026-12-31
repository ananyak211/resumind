import { describe, expect, it } from "vitest";

import { loadPrompt, renderPrompt } from "@/lib/llm/prompt";

describe("loadPrompt", () => {
  it("loads the real fact-extraction@v1 prompt and splits SYSTEM/USER", () => {
    const prompt = loadPrompt("fact-extraction", "v1");

    expect(prompt.system).toContain("Extract verifiable facts from resume bullets");
    expect(prompt.user).toBe("<bullets>{bullets_json}</bullets>");
  });

  it("throws a clear error for a prompt that does not exist", () => {
    expect(() => loadPrompt("does-not-exist", "v1")).toThrow();
  });
});

describe("renderPrompt", () => {
  it("substitutes every placeholder", () => {
    expect(renderPrompt("<a>{x}</a><b>{y}</b>", { x: "1", y: "2" })).toBe("<a>1</a><b>2</b>");
  });

  it("does not re-scan a substituted value for more placeholders", () => {
    // If the replacement were re-scanned, "{y}" inside the substituted value would also be
    // replaced - it must be left as literal text, since it's data, not template syntax.
    expect(renderPrompt("<a>{x}</a>", { x: "literal {y}" })).toBe("<a>literal {y}</a>");
  });

  it("throws when a placeholder has no value", () => {
    expect(() => renderPrompt("<a>{missing}</a>", {})).toThrow(/missing/);
  });
});
