import { describe, expect, it } from "vitest";

import { wordDiff } from "@/lib/diff/word-diff";

describe("wordDiff", () => {
  it("returns a single equal op for identical text", () => {
    expect(wordDiff("Ran 14 tests", "Ran 14 tests")).toEqual([{ type: "equal", text: "Ran 14 tests" }]);
  });

  it("marks a swapped word as a delete followed by an insert", () => {
    const ops = wordDiff("Ran 14 A/B tests", "Ran 14 A/B experiments");
    expect(ops.map((o) => o.type)).toEqual(["equal", "delete", "insert"]);
    expect(ops.find((o) => o.type === "delete")?.text).toContain("tests");
    expect(ops.find((o) => o.type === "insert")?.text).toContain("experiments");
  });

  it("marks appended text as a trailing insert", () => {
    const ops = wordDiff("Ran 14 tests", "Ran 14 tests on checkout");
    expect(ops[ops.length - 1].type).toBe("insert");
  });
});
