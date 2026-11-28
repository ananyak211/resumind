import json
from pathlib import Path

import pytest

from app.llm.fake import FakeLLMClient
from app.schemas.resume import ResumeTree
from app.services.parsing import parse_docx
from app.services.roles import recommend_titles
from tests import docx_builders


@pytest.fixture
def tree(tmp_path: Path) -> ResumeTree:
    # Evidence lines include p3 "Backend engineer with 6 years of experience.",
    # p7 "Led migration of billing service to Python 3.11.", p8 "Cut p95 latency by 40%.",
    # p10 "Built internal reporting tools.", p14 "Python, FastAPI, PostgreSQL",
    # p16 "Open-source CLI for log parsing."
    return parse_docx(docx_builders.build_styled_resume(tmp_path / "resume.docx"))


def _title(
    title: str = "Senior Backend Engineer",
    band: str = "Strong",
    stretch: bool = False,
    supporting_ids: list[str] | None = None,
    gaps: list[str] | None = None,
) -> dict[str, object]:
    return {
        "title": title,
        "band": band,
        "stretch": stretch,
        "supporting_ids": supporting_ids if supporting_ids is not None else ["p7", "p14"],
        "gaps": gaps if gaps is not None else ["Kubernetes"],
    }


def _respond(*titles: dict[str, object]) -> FakeLLMClient:
    return FakeLLMClient([json.dumps({"titles": list(titles)})])


def test_returns_a_title_with_its_supporting_lines_and_gaps(tree: ResumeTree) -> None:
    fake = _respond(_title())

    result = recommend_titles("resume-1", tree, transport=fake)

    assert result.resume_id == "resume-1"
    assert len(result.titles) == 1
    rec = result.titles[0]
    assert rec.title == "Senior Backend Engineer"
    assert rec.band == "Strong"
    assert rec.stretch is False
    assert rec.gaps == ["Kubernetes"]
    assert [s.bullet_id for s in rec.supporting] == ["p7", "p14"]
    assert rec.supporting[0].text == "Led migration of billing service to Python 3.11."


def test_stretch_flag_is_passed_through(tree: ResumeTree) -> None:
    fake = _respond(_title(title="Engineering Manager", stretch=True))

    result = recommend_titles("resume-1", tree, transport=fake)

    assert result.titles[0].stretch is True


# --- The rule: every title needs at least two real, grounded supporting items ---------------


def test_title_with_only_one_supporting_id_is_dropped(tree: ResumeTree) -> None:
    fake = _respond(_title(title="Data Scientist", supporting_ids=["p7"]))

    result = recommend_titles("resume-1", tree, transport=fake)

    assert result.titles == []


def test_title_with_no_supporting_ids_is_dropped(tree: ResumeTree) -> None:
    fake = _respond(_title(supporting_ids=[]))

    assert recommend_titles("resume-1", tree, transport=fake).titles == []


def test_hallucinated_ids_dont_count_toward_the_minimum(tree: ResumeTree) -> None:
    """One real id plus one invented id is one real id, not two — must still be dropped."""
    fake = _respond(_title(supporting_ids=["p7", "p999"]))

    assert recommend_titles("resume-1", tree, transport=fake).titles == []


def test_a_title_with_two_real_ids_plus_a_hallucinated_one_survives(tree: ResumeTree) -> None:
    fake = _respond(_title(supporting_ids=["p7", "p999", "p14"]))

    result = recommend_titles("resume-1", tree, transport=fake)

    assert len(result.titles) == 1
    assert [s.bullet_id for s in result.titles[0].supporting] == ["p7", "p14"]  # the fake id is dropped, not kept


def test_duplicate_supporting_ids_are_collapsed_and_dont_inflate_the_count(tree: ResumeTree) -> None:
    fake = _respond(_title(supporting_ids=["p7", "p7"]))

    assert recommend_titles("resume-1", tree, transport=fake).titles == []  # only one real distinct id


def test_only_valid_titles_are_kept_others_dropped(tree: ResumeTree) -> None:
    fake = _respond(
        _title(title="Senior Backend Engineer", supporting_ids=["p7", "p14"]),
        _title(title="Chief Astronaut", supporting_ids=["p999"]),
        _title(title="Platform Engineer", supporting_ids=["p8", "p10"]),
    )

    result = recommend_titles("resume-1", tree, transport=fake)

    assert [t.title for t in result.titles] == ["Senior Backend Engineer", "Platform Engineer"]


# --- No percentages anywhere -----------------------------------------------------------------


def test_a_title_containing_a_percentage_is_dropped(tree: ResumeTree) -> None:
    fake = _respond(_title(title="Backend Engineer (90% Python)"))

    assert recommend_titles("resume-1", tree, transport=fake).titles == []


def test_a_gap_containing_a_percentage_is_removed_but_the_title_survives(tree: ResumeTree) -> None:
    fake = _respond(_title(gaps=["Kubernetes", "80% cloud infrastructure experience"]))

    result = recommend_titles("resume-1", tree, transport=fake)

    assert len(result.titles) == 1
    assert result.titles[0].gaps == ["Kubernetes"]


def test_empty_and_whitespace_gaps_are_dropped(tree: ResumeTree) -> None:
    fake = _respond(_title(gaps=["Kubernetes", "  ", ""]))

    assert recommend_titles("resume-1", tree, transport=fake).titles[0].gaps == ["Kubernetes"]


# --- Count -------------------------------------------------------------------------------


def test_more_than_eight_valid_titles_is_capped_at_eight(tree: ResumeTree) -> None:
    titles = [_title(title=f"Role {i}") for i in range(10)]
    fake = _respond(*titles)

    result = recommend_titles("resume-1", tree, transport=fake)

    assert len(result.titles) == 8
    assert [t.title for t in result.titles] == [f"Role {i}" for i in range(8)]  # original order preserved


def test_a_resume_with_no_evidence_lines_skips_the_llm(tmp_path: Path, tree: ResumeTree) -> None:
    empty = ResumeTree(sections=[], warnings=[])
    fake = FakeLLMClient([])

    result = recommend_titles("resume-1", empty, transport=fake)

    assert result.titles == []
    assert fake.calls == 0


# --- Prompt content ------------------------------------------------------------------------


def test_prompt_lists_resume_lines_by_id_but_not_headings(tree: ResumeTree) -> None:
    fake = _respond(_title())

    recommend_titles("resume-1", tree, transport=fake)

    prompt = fake.prompts[0]
    assert "[p7] Led migration of billing service to Python 3.11." in prompt
    assert "[p14] Python, FastAPI, PostgreSQL" in prompt
    assert "[p5]" not in prompt  # role heading, not evidence
    assert "[p13]" not in prompt  # section heading, not evidence
