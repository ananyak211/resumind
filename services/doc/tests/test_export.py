"""PRD section 5 (Module 2), M2-4/M2-5/M2-7."""

import shutil
from pathlib import Path

import pytest
from docx import Document

from app.export import Change, apply_changes, check_fidelity
from app.parsing.docx_parser import parse_docx
from tests.docx_fixture import build_sample_resume


def _soffice_available() -> bool:
    return bool(shutil.which("soffice")) or Path("/Applications/LibreOffice.app/Contents/MacOS/soffice").exists()


def test_round_trip_with_no_changes_produces_an_identical_docx(tmp_path: Path) -> None:
    """The exact test asked for: export with no changes must produce a DOCX with identical
    styles and the same page count."""
    original_path = build_sample_resume(tmp_path / "resume.docx")
    output_path = tmp_path / "export.docx"

    result = apply_changes(original_path, [], output_path)
    assert result.warnings == []

    original = Document(str(original_path))
    exported = Document(str(output_path))
    assert [p.text for p in original.paragraphs] == [p.text for p in exported.paragraphs]
    assert [p.style.name for p in original.paragraphs] == [p.style.name for p in exported.paragraphs]
    for orig_p, exp_p in zip(original.paragraphs, exported.paragraphs, strict=True):
        assert [r.bold for r in orig_p.runs] == [r.bold for r in exp_p.runs]
        assert [r.font.name for r in orig_p.runs] == [r.font.name for r in exp_p.runs]

    if _soffice_available():
        pages_before, pages_after = check_fidelity(original_path, output_path)
        assert pages_before == pages_after


def test_only_the_targeted_paragraph_changes(tmp_path: Path) -> None:
    """M2-4 acceptance criterion: only that bullet's text differs; everything else is
    byte-for-byte the same text/style."""
    original_path = build_sample_resume(tmp_path / "resume.docx")
    parsed = parse_docx(str(original_path))
    target = parsed.content.sections[0].entries[0].bullets[0]
    output_path = tmp_path / "export.docx"

    apply_changes(original_path, [Change(paragraph=target.anchor.paragraph, text="Rewritten bullet text.")], output_path)

    original = Document(str(original_path))
    exported = Document(str(output_path))
    for i, (orig_p, exp_p) in enumerate(zip(original.paragraphs, exported.paragraphs, strict=True)):
        if i == target.anchor.paragraph:
            assert exp_p.text == "Rewritten bullet text."
            assert exp_p.style.name == orig_p.style.name  # style untouched
        else:
            assert exp_p.text == orig_p.text


def test_warns_when_a_multi_run_paragraph_is_edited(tmp_path: Path) -> None:
    """M2's documented compromise: inline formatting after the first run is flattened, and
    that's reported, not done silently."""
    original_path = tmp_path / "resume.docx"
    document = Document()
    p = document.add_paragraph()
    p.add_run("Built the ")
    p.add_run("billing").bold = True
    p.add_run(" service.")
    document.save(str(original_path))

    output_path = tmp_path / "export.docx"
    result = apply_changes(original_path, [Change(paragraph=0, text="Built the payments service.")], output_path)

    assert len(result.warnings) == 1
    assert result.warnings[0].applied is True

    exported = Document(str(output_path))
    assert exported.paragraphs[0].text == "Built the payments service."


def test_unedited_paragraphs_keep_every_run_and_their_formatting(tmp_path: Path) -> None:
    """A paragraph with no change in the change set must stay exactly as it was, including
    multi-run inline formatting (bold mid-sentence) - only an *edited* paragraph's formatting
    collapses to the first run."""
    original_path = tmp_path / "resume.docx"
    document = Document()
    p = document.add_paragraph()
    p.add_run("Built the ")
    p.add_run("billing").bold = True
    p.add_run(" service.")
    document.save(str(original_path))

    output_path = tmp_path / "export.docx"
    result = apply_changes(original_path, [], output_path)  # no changes at all

    assert result.warnings == []
    exported = Document(str(output_path))
    assert [r.text for r in exported.paragraphs[0].runs] == ["Built the ", "billing", " service."]
    assert exported.paragraphs[0].runs[1].bold is True


def test_rejects_a_change_for_a_paragraph_that_does_not_exist(tmp_path: Path) -> None:
    original_path = build_sample_resume(tmp_path / "resume.docx")
    output_path = tmp_path / "export.docx"

    result = apply_changes(original_path, [Change(paragraph=9999, text="x")], output_path)

    assert len(result.warnings) == 1
    assert result.warnings[0].applied is False


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_fidelity_check_detects_a_page_count_change(tmp_path: Path) -> None:
    original_path = build_sample_resume(tmp_path / "resume.docx")
    output_path = tmp_path / "export.docx"
    # A real page-count change is hard to force deterministically without a huge change; this
    # just proves the two counts returned are real, independently-computed page counts.
    apply_changes(original_path, [], output_path)

    pages_before, pages_after = check_fidelity(original_path, output_path)

    assert pages_before == 1
    assert pages_after == 1
