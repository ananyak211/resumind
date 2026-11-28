import { describe, expect, it } from "vitest";

import { diffWords } from "@/lib/diff";

function changedWords(tokens: { text: string; changed: boolean }[]): string[] {
  return tokens.filter((t) => t.changed).map((t) => t.text.trim());
}

describe("diffWords", () => {
  it("marks nothing changed for identical text", () => {
    const { left, right } = diffWords("Led the billing migration.", "Led the billing migration.");

    expect(left.every((t) => !t.changed)).toBe(true);
    expect(right.every((t) => !t.changed)).toBe(true);
    expect(left.map((t) => t.text).join("")).toBe("Led the billing migration.");
  });

  it("highlights only the replaced word on both sides", () => {
    const { left, right } = diffWords("Helped migrate the billing service.", "Led migrate the billing service.");

    expect(changedWords(left)).toEqual(["Helped"]);
    expect(changedWords(right)).toEqual(["Led"]);
  });

  it("highlights an inserted word only on the right", () => {
    const { left, right } = diffWords("Built reporting tools.", "Built internal reporting tools.");

    expect(changedWords(left)).toEqual([]);
    expect(changedWords(right)).toEqual(["internal"]);
  });

  it("highlights a removed word only on the left", () => {
    const { left, right } = diffWords("Built internal reporting tools.", "Built reporting tools.");

    expect(changedWords(left)).toEqual(["internal"]);
    expect(changedWords(right)).toEqual([]);
  });

  it("never marks pure whitespace tokens as changed", () => {
    const { left, right } = diffWords("Cut p95 latency by 40%.", "Reduced p95  latency by 40%.");

    for (const token of [...left, ...right]) {
      if (/^\s+$/.test(token.text)) expect(token.changed).toBe(false);
    }
  });

  it("reassembling the tokens reproduces each original string", () => {
    const original = "Owned the quarterly planning process end to end.";
    const suggested = "Led the quarterly planning process for the team.";
    const { left, right } = diffWords(original, suggested);

    expect(left.map((t) => t.text).join("")).toBe(original);
    expect(right.map((t) => t.text).join("")).toBe(suggested);
  });
});
