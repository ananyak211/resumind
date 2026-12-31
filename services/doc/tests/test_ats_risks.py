"""PRD M3-3: ATS structural risks only knowable from the original DOCX."""

from pathlib import Path

from docx import Document

from app.ats_risks import detect_ats_risks
from tests.docx_fixture import build_sample_resume


def test_a_plain_resume_has_no_risks(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")
    risks = detect_ats_risks(str(path))

    assert risks.has_tables is False
    assert risks.has_images is False
    assert risks.has_header_footer_content is False


def test_detects_a_table(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")
    document = Document(str(path))
    document.add_table(rows=2, cols=2)
    document.save(str(path))

    assert detect_ats_risks(str(path)).has_tables is True


import base64

# The smallest possible valid PNG (1x1 white pixel) - avoids adding Pillow as a test-only
# dependency just to generate a throwaway image file.
_ONE_PIXEL_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def test_detects_an_inline_image(tmp_path: Path) -> None:
    image_path = tmp_path / "logo.png"
    image_path.write_bytes(_ONE_PIXEL_PNG)

    path = build_sample_resume(tmp_path / "resume.docx")
    document = Document(str(path))
    document.add_picture(str(image_path))
    document.save(str(path))

    assert detect_ats_risks(str(path)).has_images is True


def test_detects_header_content(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")
    document = Document(str(path))
    section = document.sections[0]
    section.header.is_linked_to_previous = False
    section.header.paragraphs[0].text = "Confidential - Jordan Lee"
    document.save(str(path))

    assert detect_ats_risks(str(path)).has_header_footer_content is True
