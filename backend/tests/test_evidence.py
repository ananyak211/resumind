import json
from pathlib import Path

import pytest

from app.llm.fake import FakeLLMClient
from app.schemas.resume import ResumeTree
from app.schemas.tailoring import EvidenceLabel, EvidenceMap, JDAnalysis
from app.services.evidence import NO_EVIDENCE_REASON, map_evidence
from app.services.parsing import parse_docx
from tests import docx_builders

FIXTURES = Path(__file__).parent / "fixtures"
KUBERNETES = "preferred_skills.0"  # nothing in the styled resume mentions it
POSTGRES = "tools.1"


@pytest.fixture
def tree(tmp_path: Path) -> ResumeTree:
    # p7 "Led migration of billing service to Python 3.11.", p8 "Cut p95 latency by 40%.",
    # p14 "Python, FastAPI, PostgreSQL"; p5 is a role heading, p13 a section heading.
    return parse_docx(docx_builders.build_styled_resume(tmp_path / "resume.docx"))


@pytest.fixture
def jd() -> JDAnalysis:
    return JDAnalysis.model_validate_json((FIXTURES / "jd" / "backend_engineer.expected.json").read_text())


def _map(tree: ResumeTree, jd: JDAnalysis, *links: dict[str, object]) -> tuple[EvidenceMap, FakeLLMClient]:
    fake = FakeLLMClient([json.dumps({"links": list(links)})])
    return map_evidence(tree, jd, transport=fake), fake


def _link(requirement_id: str, label: str, bullet_ids: list[str], reason: str = "Stated in the bullet.") -> dict[str, object]:
    return {"requirement_id": requirement_id, "label": label, "bullet_ids": bullet_ids, "reason": reason}


def _label(evidence: EvidenceMap, requirement_id: str) -> EvidenceLabel:
    return next(link.label for link in evidence.links if link.requirement_id == requirement_id)


@pytest.mark.parametrize(
    "claimed",
    [
        _link(KUBERNETES, "not_supported", [], "Kubernetes is not mentioned."),  # honest answer
        _link(KUBERNETES, "matched", []),  # supported label, no bullet
        _link(KUBERNETES, "rephrasable", ["p99"]),  # bullet id that does not exist
        _link(KUBERNETES, "matched", ["p5", "p13"]),  # headings are not evidence
    ],
    ids=["honest", "no-bullets", "unknown-bullet", "headings-only"],
)
def test_requirement_without_a_supporting_bullet_is_not_supported(
    tree: ResumeTree, jd: JDAnalysis, claimed: dict[str, object]
) -> None:
    evidence, _ = _map(tree, jd, claimed)

    link = next(link for link in evidence.links if link.requirement_id == KUBERNETES)
    assert link.label is EvidenceLabel.NOT_SUPPORTED
    assert link.bullet_ids == []
    assert KUBERNETES not in {l.requirement_id for links in evidence.rewrite_targets().values() for l in links}


def test_requirement_the_model_skipped_is_not_supported(tree: ResumeTree, jd: JDAnalysis) -> None:
    evidence, _ = _map(tree, jd, _link(POSTGRES, "matched", ["p14"]))

    assert len(evidence.links) == 12  # every JD requirement gets a label
    assert _label(evidence, POSTGRES) is EvidenceLabel.MATCHED
    others = [link for link in evidence.links if link.requirement_id != POSTGRES]
    assert all(link.label is EvidenceLabel.NOT_SUPPORTED for link in others)
    assert all(link.reason == NO_EVIDENCE_REASON for link in others)


def test_supported_links_keep_only_real_bullets_and_one_line_reasons(tree: ResumeTree, jd: JDAnalysis) -> None:
    evidence, _ = _map(
        tree,
        jd,
        _link(POSTGRES, "matched", ["p14", "p99", "p14", "p5"], "Lists PostgreSQL\nin skills."),
        _link(POSTGRES, "not_supported", []),  # a second answer for the same id is ignored
        _link("required_skills.1", "rephrasable", ["p7"]),
        _link("tools.9", "matched", ["p7"]),  # unknown requirement id is ignored
    )

    postgres = next(link for link in evidence.links if link.requirement_id == POSTGRES)
    assert postgres.label is EvidenceLabel.MATCHED
    assert postgres.bullet_ids == ["p14"]
    assert postgres.reason == "Lists PostgreSQL in skills."
    assert postgres.requirement_text == "PostgreSQL"
    assert _label(evidence, "required_skills.1") is EvidenceLabel.REPHRASABLE
    assert "tools.9" not in {link.requirement_id for link in evidence.links}


def test_not_supported_links_carry_no_bullets(tree: ResumeTree, jd: JDAnalysis) -> None:
    evidence, _ = _map(tree, jd, _link(POSTGRES, "not_supported", ["p14"], "Only listed, never used."))

    postgres = next(link for link in evidence.links if link.requirement_id == POSTGRES)
    assert postgres.bullet_ids == []
    assert postgres.reason == "Only listed, never used."
    assert evidence.rewrite_targets() == {}


def test_rewrite_targets_group_supported_requirements_by_bullet(tree: ResumeTree, jd: JDAnalysis) -> None:
    evidence, _ = _map(
        tree,
        jd,
        _link("required_skills.1", "matched", ["p7", "p14"]),
        _link(POSTGRES, "matched", ["p14"]),
        _link(KUBERNETES, "not_supported", []),
    )

    targets = evidence.rewrite_targets()

    assert set(targets) == {"p7", "p14"}
    assert [link.requirement_id for link in targets["p14"]] == ["required_skills.1", POSTGRES]


def test_prompt_lists_requirements_and_evidence_lines_but_not_headings(tree: ResumeTree, jd: JDAnalysis) -> None:
    _, fake = _map(tree, jd)

    prompt = fake.prompts[0]
    assert "[required_skills.0] 5+ years of backend development experience" in prompt
    assert "[p7] Led migration of billing service to Python 3.11." in prompt
    assert "[p5]" not in prompt and "[p13]" not in prompt


def test_jd_without_requirements_skips_the_llm(tree: ResumeTree) -> None:
    empty = JDAnalysis(
        role_title="Engineer", required_skills=[], preferred_skills=[], responsibilities=[], tools=[], seniority=None
    )
    fake = FakeLLMClient([])

    assert map_evidence(tree, empty, transport=fake).links == []
    assert fake.calls == 0
