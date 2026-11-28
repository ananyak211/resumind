from pathlib import Path

import pytest

from app.schemas.resume import BlockKind, ResumeTree, SectionCorrection, SectionType
from app.services.parsing import parse_docx
from app.services.profile import CorrectionError, apply_corrections
from tests import docx_builders


@pytest.fixture
def tree(tmp_path: Path) -> ResumeTree:
    # Sections: sec-preamble, sec-p2 summary, sec-p4 experience (roles p5-p8, p9-p10),
    # sec-p11 education, sec-p13 skills (p14), sec-p15 projects (p16).
    return parse_docx(docx_builders.build_styled_resume(tmp_path / "resume.docx"))


def _section(tree: ResumeTree, section_id: str):  # type: ignore[no-untyped-def]
    return next(s for s in tree.sections if s.id == section_id)


def _ids(tree: ResumeTree, section_id: str) -> list[str]:
    return [b.id for b in _section(tree, section_id).iter_blocks() if b.kind is not BlockKind.SECTION_HEADING]


def test_moving_a_bullet_out_of_experience(tree: ResumeTree) -> None:
    result = apply_corrections(tree, {}, {"p16": "sec-p4"})  # project bullet into experience

    assert "p16" not in _ids(result, "sec-p15")
    assert _ids(result, "sec-p4")[-1] == "p16"
    assert _section(result, "sec-p4").roles[-1].bullets[-1].id == "p16"  # joins the last role


def test_moved_lines_keep_document_order(tree: ResumeTree) -> None:
    result = apply_corrections(tree, {}, {"p3": "sec-p11"})  # summary text into education

    assert _ids(result, "sec-p11") == ["p3", "p12"]
    assert _ids(result, "sec-p2") == []


def test_moving_back_to_the_original_section_restores_it(tree: ResumeTree) -> None:
    result = apply_corrections(tree, {}, {"p14": "sec-p13"})

    assert result == tree


def test_nothing_is_lost_or_duplicated(tree: ResumeTree) -> None:
    result = apply_corrections(
        tree,
        {"sec-p15": SectionCorrection(type=SectionType.EXPERIENCE)},
        {"p8": "sec-p13", "p12": "sec-p15", "p5": "sec-p11"},
    )

    def all_ids(t: ResumeTree) -> list[str]:
        return sorted(b.id for b in t.iter_blocks())

    assert all_ids(result) == all_ids(tree)


def test_moves_apply_before_retyping(tree: ResumeTree) -> None:
    result = apply_corrections(
        tree, {"sec-p13": SectionCorrection(type=SectionType.EXPERIENCE, confirmed=True)}, {"p10": "sec-p13"}
    )

    skills = _section(result, "sec-p13")
    assert skills.type is SectionType.EXPERIENCE and not skills.needs_review
    # p10 comes before p14 in the document, so it lands first, as a role without a heading.
    assert [([h.id for h in r.header], [b.id for b in r.bullets]) for r in skills.roles] == [([], ["p10"]), (["p14"], [])]


@pytest.mark.parametrize(
    ("corrections", "moves", "message"),
    [
        ({"sec-nope": SectionCorrection(confirmed=True)}, {}, "unknown section ids: sec-nope"),
        ({}, {"p7": "sec-nope"}, "unknown section ids: sec-nope"),
        ({}, {"p99": "sec-p11"}, "unknown content line ids: p99"),
        ({}, {"p2": "sec-p11"}, "unknown content line ids: p2"),  # section headings cannot move
    ],
)
def test_invalid_corrections_are_rejected(
    tree: ResumeTree, corrections: dict[str, SectionCorrection], moves: dict[str, str], message: str
) -> None:
    with pytest.raises(CorrectionError, match=message):
        apply_corrections(tree, corrections, moves)
