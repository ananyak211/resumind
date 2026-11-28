"""Convert a PDF resume to a DOCX so every later step — parsing, rewriting, in-place export —
only ever has to handle one file format.

This is a plain-text conversion: layout, columns, and styling in the source PDF are not
preserved, only the lines of text pypdf can read in order. The resulting DOCX becomes the
master file; nothing downstream needs to know the resume ever was a PDF.
"""

import io

from docx import Document
from pypdf import PdfReader
from pypdf.errors import PdfReadError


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
    for line in lines:
        document.add_paragraph(line)

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
