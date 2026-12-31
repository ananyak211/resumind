import { describe, expect, it } from "vitest";

import { companyEntityAllowList, validateCoverLetter } from "@/lib/validator/cover-letter";
import type { EntailmentJudge, FactLike } from "@/lib/validator/types";

const FACTS: FactLike[] = [{ type: "metric", value: "14" }];
const ENTAILED: EntailmentJudge = async () => ({ verdict: "entailed", unsupportedSpans: [] });
const UNSUPPORTED: EntailmentJudge = async () => ({ verdict: "unsupported", unsupportedSpans: [{ text: "x", reason: "no" }] });

describe("companyEntityAllowList", () => {
  it("extracts proper nouns from the JD and the user's notes (M6-4)", () => {
    const allowed = companyEntityAllowList("We are PayNest, a fintech startup.", "I loved reading about Project Sunrise.");
    expect(allowed).toContain("PayNest");
    expect(allowed).toContain("Project Sunrise");
  });
});

describe("validateCoverLetter", () => {
  it("passes a letter that only uses resume facts and allowed company entities", async () => {
    const result = await validateCoverLetter({
      body: "I ran 14 experiments at PayNest that improved onboarding.",
      resumeFacts: FACTS,
      companyEntities: ["PayNest"],
      judge: ENTAILED,
    });
    expect(result.status).toBe("pass");
  });

  it("blocks a letter naming a company not in the JD or notes (V2)", async () => {
    const result = await validateCoverLetter({
      body: "I'm excited to bring my experience to Globocorp.",
      resumeFacts: FACTS,
      companyEntities: ["PayNest"],
      judge: ENTAILED,
    });
    expect(result.status).toBe("block");
    expect(result.violations.some((v) => v.rule === "V2")).toBe(true);
  });

  it("blocks a letter with a number not in the resume facts (V1)", async () => {
    const result = await validateCoverLetter({
      body: "I grew revenue by 300% last year.",
      resumeFacts: FACTS,
      companyEntities: [],
      judge: ENTAILED,
    });
    expect(result.status).toBe("block");
    expect(result.violations.some((v) => v.rule === "V1")).toBe(true);
  });

  it("blocks a letter the entailment judge rejects (V8)", async () => {
    const result = await validateCoverLetter({
      body: "I did the thing.",
      resumeFacts: FACTS,
      companyEntities: [],
      judge: UNSUPPORTED,
    });
    expect(result.status).toBe("block");
    expect(result.violations.some((v) => v.rule === "V8")).toBe(true);
  });
});
