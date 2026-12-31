import { describe, expect, it } from "vitest";

import { monthsBetween, monthsSinceEpoch } from "@/lib/analysis/dates";

const TODAY = new Date("2026-03-15");

describe("monthsSinceEpoch", () => {
  it("parses a YYYY-MM date", () => {
    expect(monthsSinceEpoch("2020-06")).toBe(2020 * 12 + 5);
  });

  it("resolves 'present' against the given today", () => {
    expect(monthsSinceEpoch("present", TODAY)).toBe(2026 * 12 + 2);
  });

  it("is case-insensitive for 'present'", () => {
    expect(monthsSinceEpoch("Present", TODAY)).toBe(monthsSinceEpoch("present", TODAY));
  });

  it("returns null for unparseable text", () => {
    expect(monthsSinceEpoch("sometime last year")).toBeNull();
    expect(monthsSinceEpoch("")).toBeNull();
  });
});

describe("monthsBetween", () => {
  it("computes the month span between two dates", () => {
    expect(monthsBetween("2020-01", "2022-01")).toBe(24);
  });

  it("returns null if either side doesn't parse", () => {
    expect(monthsBetween("2020-01", "unknown")).toBeNull();
  });
});
