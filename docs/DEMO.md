# Demo script (3 minutes)

For a reviewer walking through the app live. Assumes the backend (`AUTH_MODE=dev`) and
frontend are both running locally — see the main [README](../README.md#setup) — and that
`OPENROUTER_API_KEY` is set, since every step past upload calls the real LLM through OpenRouter.

Have ready beforehand: one real or sample resume (DOCX or PDF), and one real job posting
pasted into a text file so it's a one-click paste.

| Time | Action | What to say |
|---|---|---|
| 0:00–0:25 | Open `http://localhost:3000`, upload the resume. It lands straight on "Add the job description." | "One resume, uploaded once. If it were a PDF, it'd be converted to DOCX right here — everything downstream only ever deals with one format. No intermediate step — straight to the job description." |
| 0:25–1:00 | Paste the JD, submit. | "It extracts only what the JD actually states — skills, tools, responsibilities. Nothing inferred: if the model returns something that isn't literally in the JD text, it's dropped before the user ever sees it." |
| 1:00–1:20 | Show the evidence screen: which requirements are matched, rephrasable, or not supported. | "Before anything is rewritten, every requirement is checked against the resume for existing evidence. This is also where a 'not supported' requirement shows up — the app never pretends the resume covers something it doesn't." |
| 1:20–2:00 | Click "Generate suggestions." Open one suggestion, show the reworded bullet next to the original. | "This is the core guarantee: the rewrite can only use facts already in the bullet. It's fact-checked twice — a deterministic checker for new numbers, tools, and inflated verbs, then a second LLM pass — before it's shown. [If one exists in this run] Here's a bullet the model found no safe way to improve — it says so, instead of forcing a change." |
| 2:00–2:20 | Accept one suggestion, edit one, reject one. Click export. | "Every change is the user's decision. Export edits the original paragraphs in place — formatting, bullets, everything else is byte-identical to the source file." |
| 2:20–2:45 | Open the Resume Library. Mark the version as submitted; show the lock icon. | "Once a version is linked to a submitted application, it's locked — no silent edits to something you already sent. Duplicating it is the only way to keep iterating from there." |
| 2:45–3:00 | (If time) Open "Roles for you" for the same resume. | "Same grounding rule applies here too — every title has to cite at least two real resume lines as support, and adjacent roles are labelled as a stretch, not presented as an equal match." |

### If something goes wrong live

- **LLM timeout**: the error banner says to try again; nothing the user already accepted is
  lost — re-submitting the same request is a full retry, not a restart.
- **JD paste rejected as "doesn't look like a job description"**: shows the content check
  working, not a bug — paste an actual posting with its requirements/responsibilities.

## Latest eval report

The eval harness (`python evals/run_evals.py`, see the [README](../README.md#tests-and-evals))
runs the full pipeline over sample resume/JD pairs and checks fabrication (two independent
checks), format fidelity, JD requirement coverage, and per-stage latency — failing the run
if either fabrication check finds anything, in any pair.

**No `OPENROUTER_API_KEY` is configured in this environment**, so the summary below is from
`python evals/run_evals.py --smoke` — the harness replaying scripted responses for one known
resume/JD pair, with no live model calls. It exists to prove the harness itself works
end to end (fabrication detection, round-trip checking, report generation), not to report on
real model quality. Run `python evals/run_evals.py` with a real key for an actual quality
report; it'll land in `evals/reports/` (gitignored) with this same shape.

Report: `evals/reports/20261124T085041Z.md`, generated 2026-11-24.

| Pair | Suggestions | Discarded | Coverage | Fabrications | Format fidelity | Total latency (s) |
|---|---|---|---|---|---|---|
| smoke | 1 | 2 | 33% | 0 | pass | 0.08 |

- **1 suggestion** survived both fact-check layers.
- **2 discarded**: the scripted rewrites deliberately include fabrications (an added tool,
  an added technology) — both were caught and dropped by the production pipeline's own
  fact-check before this report's independent judge even ran a second check on them.
- **0 fabrications found** by the eval's own two checks, confirming the pipeline's own gate
  worked on this run.
- **Coverage 33%**: 1 of the 3 requirements this resume had evidence for ended up with a
  surviving suggestion (the other 2 were exactly the fabricated-and-discarded rewrites above).

To reproduce: `python evals/run_evals.py --smoke` from the repo root.
