"""PRD section 4, M1-3/M1-5: DOCX -> ResumeContent."""

from pathlib import Path

from app.parsing.docx_parser import parse_docx
from tests.docx_fixture import build_sample_resume


def _sample(tmp_path: Path) -> Path:
    return build_sample_resume(tmp_path / "resume.docx")


def test_extracts_contact_block(tmp_path: Path) -> None:
    result = parse_docx(str(_sample(tmp_path)))

    assert result.content.contact.name == "Jordan Lee"
    assert result.content.contact.email == "jordan.lee@example.com"
    assert result.content.contact.links == ["linkedin.com/in/jordanlee"]


def test_mode_is_native_for_docx(tmp_path: Path) -> None:
    result = parse_docx(str(_sample(tmp_path)))

    assert result.mode == "native"


def test_keeps_original_section_headings_and_order(tmp_path: Path) -> None:
    """M1-5: original section headings and order exactly as written."""
    result = parse_docx(str(_sample(tmp_path)))

    headings = [s.heading for s in result.content.sections]
    assert headings == ["EXPERIENCE", "EDUCATION", "SKILLS"]
    assert [s.order for s in result.content.sections] == [1, 2, 3]


def test_classifies_section_kind_from_heading_text(tmp_path: Path) -> None:
    result = parse_docx(str(_sample(tmp_path)))

    kinds = {s.heading: s.kind for s in result.content.sections}
    assert kinds == {"EXPERIENCE": "experience", "EDUCATION": "education", "SKILLS": "skills"}


def test_splits_entry_header_into_title_org_location_and_dates(tmp_path: Path) -> None:
    result = parse_docx(str(_sample(tmp_path)))

    experience = result.content.sections[0]
    first = experience.entries[0]
    assert first.title == "Senior Business Analyst"
    assert first.org == "Novostack"
    assert first.location == "Noida"
    assert first.start == "Jan 2023"
    assert first.end == "present"


def test_falls_back_to_a_single_date_when_no_range_is_present(tmp_path: Path) -> None:
    """A short/intern role often has one date, not a range - must not be dropped as "no date"."""
    result = parse_docx(str(_sample(tmp_path)))

    second = result.content.sections[0].entries[1]
    assert second.start == "May 2024"
    assert second.end == ""


def test_every_bullet_has_an_anchor_pointing_at_a_real_paragraph(tmp_path: Path) -> None:
    """M1-3: an anchor per bullet (paragraph index, run range, style, line_budget_chars)."""
    path = _sample(tmp_path)
    result = parse_docx(str(path))

    from docx import Document

    document = Document(str(path))
    all_bullets = [b for s in result.content.sections for e in s.entries for b in e.bullets]
    assert len(all_bullets) >= 5

    for bullet in all_bullets:
        paragraph = document.paragraphs[bullet.anchor.paragraph]
        # The anchor must point at the paragraph this bullet's text actually came from.
        assert bullet.text in paragraph.text or paragraph.text in bullet.text
        assert bullet.anchor.line_budget_chars > 0
        assert bullet.anchor.style


def test_flags_low_confidence_lines_for_the_review_screen(tmp_path: Path) -> None:
    """M1-7: low-confidence fields are what the review screen highlights amber."""
    result = parse_docx(str(_sample(tmp_path)))

    codes = {w.code for w in result.warnings}
    assert "unclassified_line" in codes  # the bare "SQL, Python, ..." skills line


def test_preserves_bullet_order_within_an_entry(tmp_path: Path) -> None:
    result = parse_docx(str(_sample(tmp_path)))

    bullets = result.content.sections[0].entries[0].bullets
    assert [b.text for b in bullets] == [
        "Partnered with engineering and QA to launch a lending onboarding flow for 5 partner banks.",
        "Authored 40+ PRDs and BRDs used as the source of truth for cross-functional delivery.",
    ]
