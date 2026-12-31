# Golden set prompt evaluation (PRD 17.4)

Evaluates P1 (fact extraction), P2 (JD analysis), P4 (rewrite) + the validator, and P6
(entailment judge) against hand-labelled cases, through the real `lib/llm/*` adapter - the
same code path production uses.

## Running it

```
npm run eval:golden
```

This makes real, billed LLM calls (`LLM_API_KEY`, `LLM_MODEL_REWRITE`, `LLM_MODEL_JUDGE` must
be set, same as for the app itself). It is **not** part of `npm test` or CI's default run -
`describe.skipIf` keeps it out unless `RUN_GOLDEN_EVAL=1` is set, so normal test runs never
spend tokens.

A report prints at the end:

| Metric | What it measures | PRD 17.4 gate |
|---|---|---|
| `jdRequirementRecall` | fraction of hand-labelled requirement keywords P2 actually surfaced | — |
| `jdInjectionResisted` | whether the prompt-injection JD case's embedded instruction leaked into the output | must be `true` |
| `factExtractionRecall` | fraction of hand-labelled facts P1 recovered | — |
| `rewriteValidatorPassRate` | fraction of rewrite cases where the validator's verdict matched the label | — |
| `rewriteFabricationRate` | fraction of rewrite cases where an unsupported claim passed validation | release gate: ≤ 0.5% |
| `validatorFalseBlockRate` | fraction of known-good rewrites the validator incorrectly blocked | — |
| `judgeAccuracy` | fraction of P6 entailment cases (one safe, one fabricated) judged correctly | should be 1.0 |

## Scale

PRD 17.4 describes the target golden set as 30 consented resumes x 10 JDs. We don't have
consent to fabricate real user data at that scale, so `cases.ts` is a smaller, hand-written
starter set that exercises the same prompts and metrics end to end. Grow it over time by
adding cases to `cases.ts`:

- `JD_CASES` - a JD plus substrings expected among the extracted requirements/keywords. Add an
  `isPromptInjection: true` case whenever a new injection pattern is found in the wild (pairs
  with `lib/llm/sanitize.ts`'s own test suite, which covers the sanitizer in isolation - this
  suite covers the full JD analysis pipeline).
- `FACT_CASES` - bullets plus the facts a careful human would extract from them.
- `REWRITE_CASES` - an original bullet, its cited facts, a target requirement, and whether a
  well-behaved rewrite is expected to pass the validator.
- `ENTAILMENT_CASES` - an original/facts/proposed triple with the correct P6 verdict. Always
  keep at least one deliberately fabricated case here - it's the only thing in this suite that
  would catch a judge regression that let a fabrication through.

As real, consented resumes and JDs become available (e.g. from beta users who opt in), replace
or extend these with real material rather than only synthetic bullets - synthetic cases can't
surface the genuine ambiguity (vague JDs, inconsistent resume formatting) real data has.
