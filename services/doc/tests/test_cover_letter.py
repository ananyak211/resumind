"""PRD M6-6: cover letter rendering using the master's font and header."""

import io

from docx import Document
from docx.shared import Inches

from app.cover_letter import master_font, render_cover_letter


def test_renders_inline_bold_and_italic_as_separate_runs() -> None:
    docx_bytes = render_cover_letter(
        "Jordan Lee", "", ["I led <strong>14 experiments</strong> that were <em>very</em> successful."]
    )
    document = Document(io.BytesIO(docx_bytes))
    body_paragraph = next(p for p in document.paragraphs if "experiments" in p.text)

    bold_run = next(r for r in body_paragraph.runs if r.text == "14 experiments")
    italic_run = next(r for r in body_paragraph.runs if r.text == "very")
    plain_run = next(r for r in body_paragraph.runs if r.text == "I led ")

    assert bold_run.bold is True
    assert italic_run.italic is True
    assert not plain_run.bold and not plain_run.italic


def test_renders_header_and_body_paragraphs() -> None:
    docx_bytes = render_cover_letter(
        "Jordan Lee",
        "jordan@example.com | +1 555-0100",
        ["Dear Hiring Manager,", "I'm excited to apply for this role.", "Sincerely, Jordan"],
    )
    document = Document(io.BytesIO(docx_bytes))
    text = "\n".join(p.text for p in document.paragraphs)

    assert "Jordan Lee" in text
    assert "jordan@example.com | +1 555-0100" in text
    assert "Dear Hiring Manager," in text
    assert "I'm excited to apply for this role." in text


def test_honours_font_and_margin_overrides() -> None:
    docx_bytes = render_cover_letter("Jordan Lee", "", ["Body."], font_name="Georgia", font_size_pt=12, margin_in=0.5)
    document = Document(io.BytesIO(docx_bytes))

    assert document.styles["Normal"].font.name == "Georgia"
    assert document.styles["Normal"].font.size.pt == 12
    assert document.sections[0].left_margin == Inches(0.5)


def test_skips_blank_body_paragraphs() -> None:
    docx_bytes = render_cover_letter("Jordan Lee", "", ["First.", "", "   ", "Last."])
    document = Document(io.BytesIO(docx_bytes))
    texts = [p.text for p in document.paragraphs if p.text]

    assert "First." in texts
    assert "Last." in texts


def test_master_font_reads_the_original_docx_normal_style() -> None:
    document = Document()
    document.styles["Normal"].font.name = "Georgia"
    from docx.shared import Pt

    document.styles["Normal"].font.size = Pt(13)
    import tempfile
    from pathlib import Path

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "master.docx"
        document.save(str(path))
        name, size = master_font(str(path))

    assert name == "Georgia"
    assert size == 13


def test_master_font_returns_none_for_an_unreadable_file() -> None:
    import tempfile
    from pathlib import Path

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "not-a-docx.docx"
        path.write_bytes(b"not a real docx")
        name, size = master_font(str(path))

    assert name is None
    assert size is None
