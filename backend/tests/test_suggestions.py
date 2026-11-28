from pathlib import Path

import pytest

from app.services.fact_check import check_deterministic
from app.services.parsing import parse_docx
from app.services.suggestions import generate_suggestions, nearby_context
from app.storage.base import MasterResume, StoredJD
from app.storage.memory import InMemoryJDStore, InMemoryResumeStore
from tests import docx_builders
from tests.scripted_llm import JD_TEXT, ScriptedLLM


@pytest.fixture
def resume_path(tmp_path: Path) -> Path:
    return docx_builders.build_styled_resume(tmp_path / "master.docx")


def _stores(resume_path: Path) -> tuple[InMemoryResumeStore, InMemoryJDStore]:
    return (
        InMemoryResumeStore([MasterResume(id="resume-1", path=resume_path)]),
        InMemoryJDStore([StoredJD(id="jd-1", text=JD_TEXT)]),
    )


def test_returns_only_fact_checked_suggestions(resume_path: Path) -> None:
    resumes, jds = _stores(resume_path)
    llm = ScriptedLLM()
    before = resume_path.read_bytes()

    result = generate_suggestions("resume-1", "jd-1", resumes=resumes, jds=jds, transport=llm.client, max_concurrency=2)

    assert [s.bullet_id for s in result.suggestions] == ["p7"]
    suggestion = result.suggestions[0]
    assert suggestion.original == "Led migration of billing service to Python 3.11."
    assert suggestion.suggested == "Led the migration of the billing service to Python 3.11."
    assert suggestion.supporting_requirement == "Strong Python"
    assert result.discarded == 2  # Kubernetes and REST rewrites failed the fact check
    not_supported = {r.id: r.text for r in result.not_supported}
    assert not_supported["preferred_skills.0"] == "Kubernetes"
    assert "required_skills.1" not in not_supported and "tools.1" not in not_supported
    assert len(result.not_supported) == 12 - 3
    assert resume_path.read_bytes() == before  # master never modified


def test_rewrites_run_in_parallel_within_the_limit(resume_path: Path) -> None:
    resumes, jds = _stores(resume_path)
    llm = ScriptedLLM()

    generate_suggestions("resume-1", "jd-1", resumes=resumes, jds=jds, transport=llm.client, max_concurrency=2)

    assert llm.calls["RewriteResult"] == 3
    assert llm.max_active == 2


def test_jd_analysis_is_stored_and_reused(resume_path: Path) -> None:
    resumes, jds = _stores(resume_path)
    llm = ScriptedLLM()

    generate_suggestions("resume-1", "jd-1", resumes=resumes, jds=jds, transport=llm.client)
    stored = jds.get("jd-1").analysis
    generate_suggestions("resume-1", "jd-1", resumes=resumes, jds=jds, transport=llm.client)

    assert stored is not None and stored.role_title == "Senior Backend Engineer"
    assert llm.calls["JDExtraction"] == 1


def test_stored_tree_is_used_instead_of_reparsing(resume_path: Path, tmp_path: Path) -> None:
    tree = parse_docx(resume_path)
    resumes = InMemoryResumeStore([MasterResume(id="resume-1", path=tmp_path / "missing.docx", tree=tree)])
    jds = InMemoryJDStore([StoredJD(id="jd-1", text=JD_TEXT)])

    result = generate_suggestions("resume-1", "jd-1", resumes=resumes, jds=jds, transport=ScriptedLLM().client)

    assert [s.bullet_id for s in result.suggestions] == ["p7"]


def test_nearby_context_for_role_bullets_and_flat_sections(resume_path: Path) -> None:
    tree = parse_docx(resume_path)

    assert [b.text for b in nearby_context(tree, "p7")] == [
        "Senior Engineer, Acme Corp",
        "2021 - Present",
        "Cut p95 latency by 40%.",
    ]
    assert [b.text for b in nearby_context(tree, "p14")] == ["Skills"]


def test_suggestions_pass_layer_one_independently(resume_path: Path) -> None:
    resumes, jds = _stores(resume_path)
    tree = parse_docx(resume_path)

    result = generate_suggestions("resume-1", "jd-1", resumes=resumes, jds=jds, transport=ScriptedLLM().client)

    for s in result.suggestions:
        context = [b.text for b in nearby_context(tree, s.bullet_id)]
        assert check_deterministic(s.original, s.suggested, context).passed
