#!/usr/bin/env python3
"""Run the full tailoring pipeline over every sample resume/JD pair and report on it.

Usage: python evals/run_evals.py [--smoke]

For every pair this measures:
  1. fabrication  - suggestions that claim something the original bullet doesn't support,
                     caught by the deterministic checker (app.services.fact_check) and,
                     independently, by a second LLM judge (prompts/eval_fabrication_judge.md)
                     that never sees the production fact-check's own verdict.
  2. format fidelity - the same round-trip checklist backend/tests/test_writing.py uses,
                        run against the real generated suggestions, not canned text.
  3. coverage      - share of JD requirements the resume has evidence for that actually got
                      a surviving suggestion.
  4. latency       - wall-clock time per pipeline stage.

A Markdown report is written to evals/reports/. The run exits non-zero if any fabrication
was found by either check, in any pair - fabrication is a release blocker, not a metric to
trend over time.

Real runs call the real LLM through OpenRouter (same path the backend uses) and need
OPENROUTER_API_KEY.
--smoke replays scripted responses for one known pair, to check the harness itself still
works without spending any tokens or needing a key.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import traceback
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from pydantic import BaseModel  # noqa: E402

from app.llm.client import LLMError, complete_json  # noqa: E402
from app.llm.fake import FakeLLMClient  # noqa: E402
from app.schemas.resume import ResumeTree  # noqa: E402
from app.schemas.tailoring import EvidenceMap, Requirement, Suggestion  # noqa: E402
from app.services.evidence import map_requirements  # noqa: E402
from app.services.fact_check import check_deterministic  # noqa: E402
from app.services.jd_analysis import JDTooShortError, analyze_jd  # noqa: E402
from app.services.parsing import parse_docx  # noqa: E402
from app.services.suggestions import generate_suggestions, nearby_context  # noqa: E402
from app.services.writing import apply_changes  # noqa: E402
from app.storage.base import MasterResume  # noqa: E402
from app.storage.repository import InMemoryRepository, SingleResumeStore  # noqa: E402

from tests import docx_builders  # noqa: E402
from tests.test_writing import assert_round_trip, sample_change_set  # noqa: E402

JUDGE_PROMPT = "eval_fabrication_judge"
SAMPLES_DIR = REPO_ROOT / "samples"
JD_DIR = Path(__file__).resolve().parent / "data" / "jds"
REPORTS_DIR = Path(__file__).resolve().parent / "reports"

DEFAULT_RESUME_BUILDERS = (docx_builders.build_styled_resume, docx_builders.build_field_resume)


class FabricationVerdict(BaseModel):
    verdict: str  # "pass" or "fail"
    offending_phrase: str | None
    reason: str


@dataclass
class SamplePair:
    id: str
    resume_path: Path
    resume_name: str
    jd_text: str
    jd_name: str


@dataclass
class Fabrication:
    bullet_id: str
    source: str  # "deterministic" or "llm_judge"
    original: str
    suggested: str
    phrase: str | None
    reason: str


@dataclass
class PairResult:
    pair: SamplePair
    error: str | None = None
    suggestions: int = 0
    discarded: int = 0
    requirements_total: int = 0
    requirements_supported: int = 0
    requirements_covered: int = 0
    fabrications: list[Fabrication] = field(default_factory=list)
    format_fidelity: str = "skipped"  # "pass", "fail", or "skipped"
    format_fidelity_detail: str | None = None
    latencies: dict[str, float] = field(default_factory=dict)

    @property
    def coverage(self) -> float | None:
        if self.requirements_supported == 0:
            return None
        return self.requirements_covered / self.requirements_supported


def build_default_pairs(tmp_dir: Path) -> list[SamplePair]:
    jd_files = sorted(JD_DIR.glob("*.txt"))
    pairs: list[SamplePair] = []
    for builder in DEFAULT_RESUME_BUILDERS:
        resume_path = builder(tmp_dir / f"{builder.__name__}.docx")
        for jd_file in jd_files:
            jd_text = jd_file.read_text(encoding="utf-8")
            pairs.append(
                SamplePair(
                    id=f"{builder.__name__}__{jd_file.stem}",
                    resume_path=resume_path,
                    resume_name=builder.__name__,
                    jd_text=jd_text,
                    jd_name=jd_file.stem,
                )
            )
    return pairs


def discover_local_sample_pairs() -> list[SamplePair]:
    """Real resumes dropped in samples/ (gitignored). Paired against every eval JD."""
    if not SAMPLES_DIR.is_dir():
        return []
    jd_files = sorted(JD_DIR.glob("*.txt"))
    pairs: list[SamplePair] = []
    for resume_path in sorted(SAMPLES_DIR.glob("*.docx")):
        for jd_file in jd_files:
            pairs.append(
                SamplePair(
                    id=f"{resume_path.stem}__{jd_file.stem}",
                    resume_path=resume_path,
                    resume_name=resume_path.name,
                    jd_text=jd_file.read_text(encoding="utf-8"),
                    jd_name=jd_file.stem,
                )
            )
    return pairs


def _smoke_transport() -> FakeLLMClient:
    """Replays known responses for the one pair they're scripted for: build_styled_resume x
    the backend_engineer JD fixture (see backend/tests/scripted_llm.py)."""
    from tests.scripted_llm import JD_RESPONSE, MAPPING, REWRITES, VERDICT_PASS

    def respond(prompt: str, schema: type[BaseModel]) -> str:
        name = schema.__name__
        if name == "JDExtraction":
            return JD_RESPONSE
        if name == "_MappingOutput":
            return json.dumps(MAPPING)
        if name == "_LLMVerdict":
            return VERDICT_PASS
        if name == "FabricationVerdict":
            return json.dumps({"verdict": "pass", "offending_phrase": None, "reason": "Smoke test."})
        match = re.search(r"<bullet>\n(.*)\n</bullet>", prompt)
        if match and match.group(1) in REWRITES:
            return json.dumps({"new_text": REWRITES[match.group(1)], "reason": "Smoke test rewrite."})
        raise AssertionError(f"smoke transport has no scripted response for schema {name}")

    return FakeLLMClient(responder=respond)


def smoke_pair(tmp_dir: Path) -> SamplePair:
    from tests.scripted_llm import JD_TEXT

    resume_path = docx_builders.build_styled_resume(tmp_dir / "smoke_resume.docx")
    return SamplePair(id="smoke", resume_path=resume_path, resume_name="smoke_resume", jd_text=JD_TEXT, jd_name="smoke_jd")


def _time(latencies: dict[str, float], stage: str, fn, *args, **kwargs):
    start = time.perf_counter()
    try:
        return fn(*args, **kwargs)
    finally:
        latencies[stage] = time.perf_counter() - start


def evaluate_pair(pair: SamplePair, transport, tmp_dir: Path) -> PairResult:
    result = PairResult(pair=pair)
    try:
        tree: ResumeTree = parse_docx(pair.resume_path)
        master = MasterResume(id=pair.id, path=pair.resume_path, tree=tree)

        analysis = _time(result.latencies, "jd_analysis", analyze_jd, pair.jd_text, transport=transport)
        requirements = analysis.requirements()
        result.requirements_total = len(requirements)

        evidence: EvidenceMap = _time(
            result.latencies, "evidence_mapping", map_requirements, tree, requirements, transport=transport
        )
        supported_ids = {link.requirement_id for link in evidence.links if link.supported}
        result.requirements_supported = len(supported_ids)
        text_to_id = {link.requirement_text: link.requirement_id for link in evidence.links}

        suggestions_result = _time(
            result.latencies,
            "rewrite_and_fact_check",
            generate_suggestions,
            pair.id,
            pair.jd_name,
            resumes=SingleResumeStore(master),
            jds=InMemoryRepository(),
            transport=transport,
            requirements=requirements,
            evidence=evidence,
        )
        result.suggestions = len(suggestions_result.suggestions)
        result.discarded = suggestions_result.discarded
        covered_ids = {
            text_to_id[s.supporting_requirement] for s in suggestions_result.suggestions if s.supporting_requirement in text_to_id
        }
        result.requirements_covered = len(covered_ids & supported_ids)

        judge_start = time.perf_counter()
        result.fabrications = _find_fabrications(suggestions_result.suggestions, tree, transport)
        result.latencies["eval_fabrication_judge"] = time.perf_counter() - judge_start

        _check_format_fidelity(result, pair, suggestions_result.suggestions, tmp_dir)
    except (LLMError, JDTooShortError) as exc:
        result.error = f"{type(exc).__name__}: {exc}"
    except Exception:  # keep one bad pair from killing the whole eval run
        result.error = f"unexpected error:\n{traceback.format_exc()}"
    return result


def _find_fabrications(suggestions: list[Suggestion], tree: ResumeTree, transport) -> list[Fabrication]:
    findings: list[Fabrication] = []
    for suggestion in suggestions:
        context_blocks = nearby_context(tree, suggestion.bullet_id)
        context_text = [block.text for block in context_blocks]

        deterministic = check_deterministic(suggestion.original, suggestion.suggested, context_text)
        if not deterministic.passed:
            findings.append(
                Fabrication(
                    bullet_id=suggestion.bullet_id,
                    source="deterministic",
                    original=suggestion.original,
                    suggested=suggestion.suggested,
                    phrase=deterministic.offending_phrase,
                    reason=deterministic.reason,
                )
            )

        try:
            verdict = complete_json(
                JUDGE_PROMPT,
                {"original": suggestion.original, "context": "\n".join(context_text), "rewrite": suggestion.suggested},
                FabricationVerdict,
                transport=transport,
            )
        except LLMError as exc:
            findings.append(
                Fabrication(
                    bullet_id=suggestion.bullet_id,
                    source="llm_judge",
                    original=suggestion.original,
                    suggested=suggestion.suggested,
                    phrase=None,
                    reason=f"Judge call failed, treated as a finding: {exc}",
                )
            )
            continue
        if verdict.verdict != "pass":
            findings.append(
                Fabrication(
                    bullet_id=suggestion.bullet_id,
                    source="llm_judge",
                    original=suggestion.original,
                    suggested=suggestion.suggested,
                    phrase=verdict.offending_phrase,
                    reason=verdict.reason,
                )
            )
    return findings


def _check_format_fidelity(result: PairResult, pair: SamplePair, suggestions: list[Suggestion], tmp_dir: Path) -> None:
    if not suggestions:
        result.format_fidelity = "skipped"
        result.format_fidelity_detail = "no surviving suggestions to apply"
        return
    change_set = {s.bullet_id: s.suggested for s in suggestions}
    output_path = tmp_dir / f"{pair.id}_tailored.docx"
    start = time.perf_counter()
    try:
        warnings = apply_changes(pair.resume_path, change_set, output_path)
        assert_round_trip(pair.resume_path, output_path, change_set, warnings)
        result.format_fidelity = "pass"
    except AssertionError as exc:
        result.format_fidelity = "fail"
        result.format_fidelity_detail = str(exc) or "round-trip checklist failed"
    finally:
        result.latencies["format_fidelity"] = time.perf_counter() - start


def render_report(results: list[PairResult]) -> str:
    total_fabrications = sum(len(r.fabrications) for r in results)
    total_errors = sum(1 for r in results if r.error)
    lines = [
        "# Eval report",
        "",
        f"Generated: {datetime.now(UTC).isoformat()}",
        "",
        f"Pairs run: {len(results)} | Fabrications found: {total_fabrications} | Pipeline errors: {total_errors}",
        "",
        "## Summary",
        "",
        "| Pair | Suggestions | Discarded | Coverage | Fabrications | Format fidelity | Total latency (s) |",
        "|---|---|---|---|---|---|---|",
    ]
    for r in results:
        if r.error:
            lines.append(f"| {r.pair.id} | - | - | - | - | - | error |")
            continue
        coverage = "n/a" if r.coverage is None else f"{r.coverage:.0%}"
        total_latency = sum(r.latencies.values())
        lines.append(
            f"| {r.pair.id} | {r.suggestions} | {r.discarded} | {coverage} | {len(r.fabrications)} "
            f"| {r.format_fidelity} | {total_latency:.2f} |"
        )

    lines += ["", "## Latency by stage (seconds)", "", "| Pair | " + " | ".join(_ALL_STAGES) + " |", "|---|" + "---|" * len(_ALL_STAGES)]
    for r in results:
        cells = [f"{r.latencies.get(stage, 0.0):.2f}" if stage in r.latencies else "-" for stage in _ALL_STAGES]
        lines.append(f"| {r.pair.id} | " + " | ".join(cells) + " |")

    lines += ["", "## Failures", ""]
    any_failure = False
    for r in results:
        if r.error:
            any_failure = True
            lines += [f"### {r.pair.id}: pipeline error", "", "```", r.error, "```", ""]
        if r.format_fidelity == "fail":
            any_failure = True
            lines += [f"### {r.pair.id}: format fidelity failed", "", "```", r.format_fidelity_detail or "", "```", ""]
        for f_ in r.fabrications:
            any_failure = True
            lines += [
                f"### {r.pair.id}: fabrication in `{f_.bullet_id}` (caught by {f_.source})",
                "",
                f"- **Original:** {f_.original}",
                f"- **Suggested:** {f_.suggested}",
                f"- **Offending phrase:** {f_.phrase!r}",
                f"- **Reason:** {f_.reason}",
                "",
            ]
    if not any_failure:
        lines.append("None.")

    return "\n".join(lines) + "\n"


_ALL_STAGES = ("jd_analysis", "evidence_mapping", "rewrite_and_fact_check", "eval_fabrication_judge", "format_fidelity")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--smoke", action="store_true", help="Replay scripted responses for one known pair; no API key needed."
    )
    args = parser.parse_args()

    import tempfile

    with tempfile.TemporaryDirectory(prefix="evals-") as tmp:
        tmp_dir = Path(tmp)

        if args.smoke:
            pairs = [smoke_pair(tmp_dir)]
            transport = _smoke_transport()
        else:
            pairs = build_default_pairs(tmp_dir) + discover_local_sample_pairs()
            transport = None  # None -> the real LLM via OpenRouter, same as production (app.llm.client)

        print(f"Running {len(pairs)} sample pair(s){' (smoke mode)' if args.smoke else ''}...")
        results = [evaluate_pair(pair, transport, tmp_dir) for pair in pairs]

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    report_path = REPORTS_DIR / f"{datetime.now(UTC).strftime('%Y%m%dT%H%M%SZ')}.md"
    report_path.write_text(render_report(results), encoding="utf-8")

    total_fabrications = sum(len(r.fabrications) for r in results)
    total_errors = sum(1 for r in results if r.error)
    print(f"Report written to {report_path}")
    print(f"Fabrications found: {total_fabrications} | Pipeline errors: {total_errors}")

    return 1 if total_fabrications > 0 else 0


if __name__ == "__main__":
    sys.exit(main())
