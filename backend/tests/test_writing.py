import zipfile
from collections.abc import Callable
from pathlib import Path

import pytest
from docx import Document
from docx.oxml.ns import qn
from lxml import etree

from app.schemas.resume import BlockKind, ChangeWarning, ResumeTree
from app.services.parsing import parse_docx, resolve_paragraph
from app.services.writing import TYPED_BULLET, apply_changes
from tests import docx_builders


def sample_change_set(tree: ResumeTree, count: int = 3) -> dict[str, str]:
    """Up to `count` changes, preferring bullets, then plain text lines."""
    editable = [b for b in tree.iter_blocks() if b.kind in (BlockKind.BULLET, BlockKind.TEXT)]
    editable.sort(key=lambda b: b.kind is not BlockKind.BULLET)
    return {block.id: f"Reworded line {n}." for n, block in enumerate(editable[:count], start=1)}


def _xml(element: etree._Element | None) -> bytes:
    return b"" if element is None else etree.tostring(element)


def _section_outline(tree: ResumeTree) -> list[tuple[str, str | None]]:
    return [(s.type.value, s.heading.text if s.heading else None) for s in tree.sections]


def assert_round_trip(
    original: Path, output: Path, change_set: dict[str, str], warnings: list[ChangeWarning]
) -> None:
    # (d) the file opens and is a valid zip
    with zipfile.ZipFile(output) as archive:
        assert archive.testzip() is None
    before_doc, after_doc = Document(str(original)), Document(str(output))

    tree = parse_docx(original)
    blocks = {b.id: b for b in tree.iter_blocks()}
    skipped = {w.block_id for w in warnings if not w.applied}
    applied = {block_id for block_id in change_set if block_id in blocks and block_id not in skipped}
    changed_elements = {resolve_paragraph(after_doc, blocks[i].location)._p: i for i in applied}

    # (c) paragraph count and section order are identical
    before_ps = list(before_doc.element.body.iter(qn("w:p")))
    after_ps = list(after_doc.element.body.iter(qn("w:p")))
    assert len(after_ps) == len(before_ps)
    assert _section_outline(parse_docx(output)) == _section_outline(tree)

    for before_p, after_p in zip(before_ps, after_ps, strict=True):
        block_id = changed_elements.get(after_p)
        if block_id is None:
            # (a) unchanged paragraphs are byte-identical: same text, runs and formatting
            assert _xml(after_p) == _xml(before_p)
            continue
        # (b) changed paragraphs keep paragraph style, numbering and every run's formatting
        assert _xml(after_p.pPr) == _xml(before_p.pPr), block_id
        before_runs, after_runs = before_p.findall(qn("w:r")), after_p.findall(qn("w:r"))
        assert [_xml(r.rPr) for r in after_runs] == [_xml(r.rPr) for r in before_runs], block_id
        after_text = "".join(t.text or "" for t in after_p.iter(qn("w:t")))
        assert after_text.endswith(change_set[block_id].lstrip()), block_id
        typed = TYPED_BULLET.match(blocks[block_id].text)
        if typed:
            assert after_text.startswith(typed.group(0)), block_id


@pytest.mark.parametrize("build", docx_builders.ALL_BUILDERS, ids=lambda b: b.__name__)
def test_round_trip_preserves_everything_but_the_changes(
    tmp_path: Path, build: Callable[[Path], Path]
) -> None:
    original = build(tmp_path / "original.docx")
    original_bytes = original.read_bytes()
    change_set = sample_change_set(parse_docx(original))
    assert len(change_set) == 3

    warnings = apply_changes(original, change_set, tmp_path / "out.docx")

    assert original.read_bytes() == original_bytes
    assert_round_trip(original, tmp_path / "out.docx", change_set, warnings)


def test_changed_bullet_keeps_first_run_font_and_list_style(tmp_path: Path) -> None:
    original = docx_builders.build_styled_resume(tmp_path / "original.docx")
    bullet = parse_docx(original).sections[2].roles[0].bullets[0]  # "Led migration of **billing** ..."

    warnings = apply_changes(original, {bullet.id: "Migrated the billing service."}, tmp_path / "out.docx")

    paragraph = resolve_paragraph(Document(str(tmp_path / "out.docx")), bullet.location)
    assert paragraph.text == "Migrated the billing service."
    assert paragraph.style.name == "List Bullet"
    assert [r.text for r in paragraph.runs] == ["Migrated the billing service.", "", ""]
    assert paragraph.runs[0].bold is None
    assert warnings == [
        ChangeWarning(
            block_id=bullet.id,
            applied=True,
            message="inline formatting after the first run was replaced by the first run's",
        )
    ]


def test_typed_bullet_glyph_is_kept(tmp_path: Path) -> None:
    original = docx_builders.build_text_heading_resume(tmp_path / "original.docx")
    roles = parse_docx(original).sections[1].roles
    glyph, dash = roles[0].bullets

    apply_changes(original, {glyph.id: "Automated KPI reporting.", dash.id: "Owned dbt models."}, tmp_path / "o.docx")

    document = Document(str(tmp_path / "o.docx"))
    assert resolve_paragraph(document, glyph.location).text == "• Automated KPI reporting."
    assert resolve_paragraph(document, dash.location).text == "- Owned dbt models."


def test_table_cell_change_lands_in_the_right_cell(tmp_path: Path) -> None:
    original = docx_builders.build_table_resume(tmp_path / "original.docx")

    apply_changes(original, {"t0r0c1p2": "Led the on-call rotation."}, tmp_path / "out.docx")

    cell = Document(str(tmp_path / "out.docx")).tables[0].rows[0].cells[1]
    assert [p.text for p in cell.paragraphs] == [
        "Experience",
        "Platform Engineer, Delta Co",
        "Led the on-call rotation.",
    ]


@pytest.mark.parametrize(
    ("build", "block_id", "new_text", "reason"),
    [
        (docx_builders.build_styled_resume, "p1", "Reworded contact line", "outside its runs"),
        (docx_builders.build_field_resume, "p3", "Reworded page line", "field"),
        (docx_builders.build_styled_resume, "p99", "Anything", "no such block"),
        (docx_builders.build_styled_resume, "p3", "   ", "empty"),
        (docx_builders.build_styled_resume, "p3", "Two\nlines", "line break"),
    ],
)
def test_unsafe_changes_are_skipped_with_a_warning(
    tmp_path: Path, build: Callable[[Path], Path], block_id: str, new_text: str, reason: str
) -> None:
    original = build(tmp_path / "original.docx")

    warnings = apply_changes(original, {block_id: new_text}, tmp_path / "out.docx")

    assert len(warnings) == 1
    assert warnings[0].block_id == block_id and not warnings[0].applied
    assert reason in warnings[0].message
    assert_round_trip(original, tmp_path / "out.docx", {block_id: new_text}, warnings)


def test_refuses_to_overwrite_the_original(tmp_path: Path) -> None:
    original = docx_builders.build_styled_resume(tmp_path / "original.docx")
    before = original.read_bytes()

    with pytest.raises(ValueError):
        apply_changes(original, {"p3": "New summary."}, original)

    assert original.read_bytes() == before
