"""Convert a PDF resume to a DOCX so every later step — parsing, rewriting, in-place export —
only ever has to handle one file format.

This is a plain-text conversion: layout, columns, and styling in the source PDF are not
preserved, only the lines of text pypdf can read in order. The resulting DOCX becomes the
master file; nothing downstream needs to know the resume ever was a PDF.

Word's blank-document defaults (1"/1.25" margins, ~8pt space-after-paragraph, 1.08x line
spacing, an unset font that each renderer substitutes differently) are tuned for prose, not a
dense one-page resume: applied as-is to 50+ short lines, they alone can push a resume that fit
on one page as a PDF onto two or three once reflowed. Margins, spacing and an explicit font are
set tightly below for exactly that reason - this still can't recreate the original PDF's layout
(columns, exact line breaks, embedded font), but it keeps a typical resume's line count close to
what it was, instead of adding a page of width through generic prose defaults alone.
"""

import io

from docx import Document
from docx.shared import Inches, Pt
from pypdf import PdfReader
from pypdf.errors import PdfReadError

_FONT_NAME = "Calibri"
_FONT_SIZE = Pt(10)
_MARGIN = Inches(0.4)


def pdf_to_docx(data: bytes) -> bytes:
    from app.services.uploads import UploadRejected

    try:
        reader = PdfReader(io.BytesIO(data))
    except PdfReadError:
        raise UploadRejected(422, "invalid_pdf", "The file could not be read as a PDF.") from None

    if reader.is_encrypted:
        raise UploadRejected(
            422, "password_protected", "The file is password-protected. Remove the password and upload it again."
        )

    try:
        lines = [
            line.strip()
            for page in reader.pages
            for line in (page.extract_text() or "").splitlines()
            if line.strip()
        ]
    except Exception:
        raise UploadRejected(422, "invalid_pdf", "The file could not be read as a PDF.") from None

    if not lines:
        raise UploadRejected(
            422,
            "unreadable_pdf",
            "No text could be extracted from this PDF. If it's a scanned image, upload a DOCX instead.",
        )

    document = Document()

    section = document.sections[0]
    section.top_margin = section.bottom_margin = section.left_margin = section.right_margin = _MARGIN

    normal = document.styles["Normal"]
    normal.font.name = _FONT_NAME
    normal.font.size = _FONT_SIZE

    for line in lines:
        paragraph = document.add_paragraph(line)
        paragraph.paragraph_format.space_before = Pt(0)
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.line_spacing = 1.0

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
