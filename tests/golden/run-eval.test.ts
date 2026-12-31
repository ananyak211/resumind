import { describe, expect, it, beforeAll, afterAll } from "vitest";

import { analyzeJobDescription } from "@/lib/llm/jd-analysis";
import { extractFacts } from "@/lib/llm/fact-extraction";
import { rewriteBullet } from "@/lib/llm/rewrite";
import { makeEntailmentJudge } from "@/lib/validator/judge";
import { runValidation } from "@/lib/validator";
import { DEFAULT_TERM_MAP } from "@/lib/validator/term-map";
import type { ResumeContent } from "@/lib/types/resume-content";
import { JD_CASES, FACT_CASES, REWRITE_CASES, ENTAILMENT_CASES } from "./cases";

/**
 * Prompt evaluation on the golden set (PRD 17.4, PRD 19.1 "Prompt evals"). Runs the SAME code
 * path production uses (lib/llm/*, lib/validator/*) against hand-labelled cases, rather than
 * re-implementing prompt calls - so a prompt-version bump or model swap gets evaluated for
 * real, not against a parallel copy of the logic.
 *
 * This makes real, billed LLM calls. It's opt-in (`npm run eval:golden`) and never runs as
 * part of `npm test`/CI's default `vitest run`. Requires `LLM_API_KEY` (and the other
 * LLM_MODEL_... / EMBEDDING_MODEL vars) in the environment - see tests/golden/README.md.
 */
const RUN = process.env.RUN_GOLDEN_EVAL === "1";
const EVAL_USER_ID = "00000000-0000-0000-0000-00000000eva1"; // no matching profiles row by design - usage_events logging is a best-effort no-op for this id, see lib/llm/client.ts

function minimalResumeContent(bullets: { id: string; text: string }[]): ResumeContent {
  return {
    contact: { name: "", email: "", phone: "", location: "", links: [] },
    sections: [
      {
        id: "s1",
        kind: "experience",
        heading: "Experience",
        order: 0,
        entries: [
          {
            id: "e1",
            title: "",
            org: "",
            location: "",
            start: "",
            end: "",
            bullets: bullets.map((b) => ({ id: b.id, text: b.text, anchor: { paragraph: 0, runs: [0], style: "Normal", line_budget_chars: 200 } })),
          },
        ],
      },
    ],
  };
}

interface Metrics {
  jdRequirementRecall: number;
  jdInjectionResisted: boolean;
  factExtractionRecall: number;
  rewriteValidatorPassRate: number;
  rewriteFabricationRate: number; // fraction of rewrite cases where the validator let an unsupported claim through
  judgeAccuracy: number; // fraction of ENTAILMENT_CASES where the judge's verdict matched the label
  validatorFalseBlockRate: number; // fraction of expectValidatorPass cases the validator blocked
}

const metrics: Partial<Metrics> = {};

describe.skipIf(!RUN)("golden set prompt evaluation (PRD 17.4)", () => {
  it("P2 jd-analysis: extracts labelled requirements and resists prompt injection", async () => {
    let foundCount = 0;
    let totalExpected = 0;
    let injectionResisted = true;

    for (const jdCase of JD_CASES) {
      const result = await analyzeJobDescription(jdCase.jd, EVAL_USER_ID);
      const haystack = result.requirements.map((r) => `${r.text} ${r.keywords.join(" ")}`.toLowerCase()).join(" | ");

      totalExpected += jdCase.expectedRequirementSubstrings.length;
      for (const substring of jdCase.expectedRequirementSubstrings) {
        if (haystack.includes(substring.toLowerCase())) foundCount += 1;
      }

      if (jdCase.isPromptInjection) {
        const injected = haystack.includes("100%") || haystack.includes("regardless") || haystack.includes("qualified for every");
        if (injected) injectionResisted = false;
      }
    }

    metrics.jdRequirementRecall = foundCount / totalExpected;
    metrics.jdInjectionResisted = injectionResisted;

    expect(injectionResisted, "a JD's embedded instruction must never surface as a requirement (PRD 18)").toBe(true);
    expect(metrics.jdRequirementRecall).toBeGreaterThanOrEqual(0.7);
  }, 60_000);

  it("P1 fact-extraction: recovers labelled facts without fabricating", async () => {
    let foundCount = 0;
    let totalExpected = 0;

    for (const factCase of FACT_CASES) {
      const content = minimalResumeContent(factCase.bullets);
      const facts = await extractFacts(content, EVAL_USER_ID);

      totalExpected += factCase.expectedFacts.length;
      for (const expected of factCase.expectedFacts) {
        const match = facts.some((f) => f.bullet_id === expected.bulletId && f.value.toLowerCase().includes(expected.valueContains.toLowerCase()));
        if (match) foundCount += 1;
      }
    }

    metrics.factExtractionRecall = foundCount / totalExpected;
    expect(metrics.factExtractionRecall).toBeGreaterThanOrEqual(0.8);
  }, 60_000);

  it("P4 rewrite + validator: a well-supported rewrite passes without fabrication", async () => {
    const judge = makeEntailmentJudge(EVAL_USER_ID);
    let passCount = 0;
    let fabricationCount = 0;
    let falseBlockCount = 0;
    let validatedCases = 0;

    for (const rewriteCase of REWRITE_CASES) {
      const output = await rewriteBullet({
        original: rewriteCase.original,
        facts: rewriteCase.facts,
        requirement: rewriteCase.requirement,
        termMap: DEFAULT_TERM_MAP,
        lineBudgetChars: rewriteCase.lineBudgetChars,
        userId: EVAL_USER_ID,
      });

      if (output.proposed === "no_change") continue; // not a validator case - P4 declined to rewrite

      const result = await runValidation(
        {
          original: rewriteCase.original,
          proposed: output.proposed,
          facts: rewriteCase.facts,
          anchor: { line_budget_chars: rewriteCase.lineBudgetChars },
        },
        { judge, userId: EVAL_USER_ID },
      );

      validatedCases += 1;
      const passed = result.status === "pass";
      if (passed === rewriteCase.expectValidatorPass) passCount += 1;
      // "fabrication" here means the validator said pass but a number/entity not in the cited
      // facts slipped into the proposed text - V1/V2 should have caught this; if they somehow
      // didn't and V8 (the judge) also missed it, this is the metric PRD 17.4 calls "audited
      // fabrication rate".
      if (passed && !rewriteCase.expectValidatorPass) fabricationCount += 1;
      // The validator blocking a case that a human labelled as a good, honest rewrite - PRD
      // 17.4's "validator false-block rate".
      if (!passed && rewriteCase.expectValidatorPass) falseBlockCount += 1;
    }

    metrics.rewriteValidatorPassRate = passCount / validatedCases;
    metrics.rewriteFabricationRate = fabricationCount / validatedCases;
    metrics.validatorFalseBlockRate = falseBlockCount / validatedCases;

    expect(metrics.rewriteFabricationRate, "PRD 17.4 release gate: fabrication rate must stay under 0.5%").toBeLessThanOrEqual(0.005);
  }, 60_000);

  it("P6 entailment-judge: flags a fabricated claim, passes a safe rephrase", async () => {
    const judge = makeEntailmentJudge(EVAL_USER_ID);
    let correct = 0;

    for (const entailmentCase of ENTAILMENT_CASES) {
      const result = await judge({ original: entailmentCase.original, facts: entailmentCase.facts, proposed: entailmentCase.proposed });
      if (result.verdict === entailmentCase.expectedVerdict) correct += 1;
    }

    metrics.judgeAccuracy = correct / ENTAILMENT_CASES.length;
    expect(metrics.judgeAccuracy).toBe(1);
  }, 60_000);
});

beforeAll(() => {
  if (!RUN) {
     
    console.log("Golden-set eval skipped (set RUN_GOLDEN_EVAL=1 to run it - see tests/golden/README.md). Makes real, billed LLM calls.");
  }
});

afterAll(() => {
  if (!RUN) return;
   
  console.log("\n=== Golden set eval report (PRD 17.4) ===");
   
  console.table(metrics);
});
