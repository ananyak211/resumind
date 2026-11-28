import json
from pathlib import Path

import pytest

from app.llm.fake import FakeLLMClient
from app.schemas.resume import Block, ResumeTree
from app.schemas.tailoring import EvidenceLabel, EvidenceLink, EvidenceMap, RewriteResult
from app.services.parsing import parse_docx
from app.services.rewriter import NotLinkedError, RewriteRejectedError, rewrite_bullet
from tests import docx_builders

ORIGINAL = "Led migration of billing service to Python 3.11."  # p7, 48 characters -> limit 57


@pytest.fixture
def tree(tmp_path: Path) -> ResumeTree:
    return parse_docx(docx_builders.build_styled_resume(tmp_path / "resume.docx"))


def _block(tree: ResumeTree, block_id: str) -> Block:
    return next(block for block in tree.iter_blocks() if block.id == block_id)


def _link(bullet_ids: list[str], label: EvidenceLabel = EvidenceLabel.MATCHED) -> EvidenceLink:
    return EvidenceLink(
        requirement_id="required_skills.1",
        requirement_text="Strong Python",
        label=label,
        bullet_ids=bullet_ids,
        reason="Names Python.",
    )


def _fake(new_text: str, reason: str = "Uses the JD's wording for Python.") -> FakeLLMClient:
    return FakeLLMClient([json.dumps({"new_text": new_text, "reason": reason})])


def _context(tree: ResumeTree) -> list[Block]:
    return [_block(tree, i) for i in ("p5", "p6", "p8")]  # role heading, dates, sibling bullet


def test_rewrites_a_linked_bullet(tree: ResumeTree) -> None:
    fake = _fake("Led the billing service migration to Python 3.11.", "Addresses\n'Strong Python'.")

    result = rewrite_bullet(_block(tree, "p7"), _context(tree), [_link(["p7"])], transport=fake)

    assert result == RewriteResult(
        new_text="Led the billing service migration to Python 3.11.", reason="Addresses 'Strong Python'."
    )
    prompt = fake.prompts[0]
    assert f"<bullet>\n{ORIGINAL}\n</bullet>" in prompt
    assert "Senior Engineer, Acme Corp\n2021 - Present\nCut p95 latency by 40%." in prompt
    assert "- Strong Python" in prompt
    assert "at most 57 characters" in prompt and "the original is 48" in prompt


@pytest.mark.parametrize(
    ("block_id", "links", "message"),
    [
        ("p7", [_link([], EvidenceLabel.NOT_SUPPORTED)], "not_supported"),
        ("p7", [_link(["p8"])], "not linked"),
        ("p7", [_link(["p7"]), _link(["p8"])], "not linked"),
        ("p7", [], "no requirements"),
        ("p5", [_link(["p5"])], "only bullets"),  # role heading
    ],
)
def test_refuses_bullets_not_linked_by_evidence_mapping(
    tree: ResumeTree, block_id: str, links: list[EvidenceLink], message: str
) -> None:
    fake = FakeLLMClient([])

    with pytest.raises(NotLinkedError, match=message):
        rewrite_bullet(_block(tree, block_id), [], links, transport=fake)

    assert fake.calls == 0


@pytest.mark.parametrize(
    ("new_text", "problem"),
    [
        ("Led and owned the end-to-end migration of billing to Python 3.11.", "longer than 57"),
        ("Led migration of billing service to Python 3.11, cutting costs 30%.", "longer than 57"),
        ("Led billing migration to Python 3.11, saving 30%.", "number"),
        ("Led billing migration to Python 3.11 in 2021.", "number"),  # year from the role heading
        ("Led billing migration to Python 3.12.", "number"),
        ("Led billing migration\nto Python 3.11.", "more than one line"),
        ("   ", "empty"),
    ],
)
def test_suggestions_breaking_the_rules_are_rejected(tree: ResumeTree, new_text: str, problem: str) -> None:
    with pytest.raises(RewriteRejectedError, match=problem) as excinfo:
        rewrite_bullet(_block(tree, "p7"), _context(tree), [_link(["p7"])], transport=_fake(new_text))

    if new_text.strip():
        assert new_text.strip() not in str(excinfo.value)  # resume text stays out of errors


def test_existing_numbers_and_exact_length_limit_are_allowed(tree: ResumeTree) -> None:
    new_text = "Migrated the entire billing service across to Python 3.11"  # same numbers
    assert len(new_text) == 57

    result = rewrite_bullet(_block(tree, "p7"), [], [_link(["p7"])], transport=_fake(new_text))

    assert result.new_text == new_text


def test_typed_bullet_glyph_is_not_sent_or_counted(tmp_path: Path) -> None:
    tree = parse_docx(docx_builders.build_text_heading_resume(tmp_path / "text.docx"))
    bullet = tree.sections[1].roles[0].bullets[0]  # "• Automated weekly KPI reports."
    fake = _fake("• Automated the weekly KPI reports.")

    result = rewrite_bullet(bullet, [], [_link([bullet.id])], transport=fake)

    assert "<bullet>\nAutomated weekly KPI reports.\n</bullet>" in fake.prompts[0]
    assert result.new_text == "Automated the weekly KPI reports."  # the writer re-adds the glyph


def test_only_bullets_linked_by_evidence_mapping_are_rewritten(tree: ResumeTree) -> None:
    evidence = EvidenceMap(
        links=[
            _link(["p7"]),
            EvidenceLink(
                requirement_id="preferred_skills.0",
                requirement_text="Kubernetes",
                label=EvidenceLabel.NOT_SUPPORTED,
                bullet_ids=[],
                reason="Not mentioned.",
            ),
        ]
    )
    fake = _fake("Led the billing service migration to Python 3.11.")

    rewritten = {
        bullet_id: rewrite_bullet(_block(tree, bullet_id), [], links, transport=fake)
        for bullet_id, links in evidence.rewrite_targets().items()
    }

    assert list(rewritten) == ["p7"]
    assert "Kubernetes" not in fake.prompts[0]
