"""PRD section 4, M1-4: PDF -> ResumeContent in "template mode"."""

import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

from app.parsing.pdf_parser import parse_pdf
from tests.docx_fixture import build_sample_resume


def _soffice() -> str | None:
    return shutil.which("soffice") or (
        "/Applications/LibreOffice.app/Contents/MacOS/soffice"
        if Path("/Applications/LibreOffice.app/Contents/MacOS/soffice").exists()
        else None
    )


def _sample_pdf(tmp_path: Path) -> Path:
    """Converts the same sample DOCX used by test_docx_parser.py to PDF via LibreOffice, so
    both parsers are checked against equivalent, known-correct content."""
    soffice = _soffice()
    if not soffice:
        pytest.skip("LibreOffice not available to render the PDF fixture")

    docx_path = build_sample_resume(tmp_path / "resume.docx")
    subprocess.run(
        [soffice, "--headless", "--convert-to", "pdf", "--outdir", str(tmp_path), str(docx_path)],
        capture_output=True,
        timeout=60,
        check=True,
    )
    return tmp_path / "resume.pdf"


def test_mode_is_template_for_pdf(tmp_path: Path) -> None:
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    assert result.mode == "template"


def test_extracts_contact_block(tmp_path: Path) -> None:
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    assert result.content.contact.name == "Jordan Lee"
    assert result.content.contact.email == "jordan.lee@example.com"
    assert result.content.contact.links == ["linkedin.com/in/jordanlee"]


def test_keeps_original_section_headings_and_order(tmp_path: Path) -> None:
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    assert [s.heading for s in result.content.sections] == ["EXPERIENCE", "EDUCATION", "SKILLS"]


def test_recombines_a_bullet_wrapped_across_two_rendered_lines(tmp_path: Path) -> None:
    """The first bullet wraps onto a second visual line in the rendered PDF - PyMuPDF reports
    that as two separate "lines"; they must come back together as one bullet, not two."""
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    bullets = result.content.sections[0].entries[0].bullets
    assert bullets[0].text == "Partnered with engineering and QA to launch a lending onboarding flow for 5 partner banks."


def test_keeps_two_separate_bullets_that_share_one_text_block(tmp_path: Path) -> None:
    """LibreOffice's PDF export puts consecutive bullet-list paragraphs in one PyMuPDF block -
    they must still come back as two distinct bullets, not merged into one."""
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    bullets = result.content.sections[0].entries[0].bullets
    assert len(bullets) == 2
    assert bullets[1].text == "Authored 40+ PRDs and BRDs used as the source of truth for cross-functional delivery."


def test_splits_entry_header_into_title_org_location_and_dates(tmp_path: Path) -> None:
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    first = result.content.sections[0].entries[0]
    assert first.title == "Senior Business Analyst"
    assert first.org == "Novostack"
    assert first.location == "Noida"
    assert first.start == "Jan 2023"
    assert first.end == "present"


def test_anchors_are_synthetic_and_internally_consistent(tmp_path: Path) -> None:
    """Template mode has no original paragraphs to anchor to (M1-4) - anchors still have to
    exist and be well-formed, just not meaningful against any original file."""
    result = parse_pdf(str(_sample_pdf(tmp_path)))

    all_bullets = [b for s in result.content.sections for e in s.entries for b in e.bullets]
    assert len(all_bullets) >= 4
    for bullet in all_bullets:
        assert bullet.anchor.line_budget_chars > 0
        assert bullet.anchor.style == "Normal"
