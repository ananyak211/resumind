"""Upload validation (PRD M1-1, M1-2, and the error states listed in section 4): file type
sniffed from content (never trusted from the filename or a client-sent content-type), size,
password protection, and page count - both DOCX and PDF are capped at 3 pages, which for DOCX
means actually rendering it (via LibreOffice, already part of this service for export) rather
than guessing from paragraph count.
"""

import zipfile
from pathlib import Path

import pymupdf as fitz

from app.convert import ConversionFailed, docx_page_count

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_PAGES = 3
_OLE2_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


class UploadRejected(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def sniff_file_type(data: bytes) -> str:
    """Returns "docx" or "pdf" based on the file's actual magic bytes. Raises
    UploadRejected("unsupported_file_type") for anything else - a renamed .exe with a .docx
    extension is still rejected here, long before any parser touches it."""
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data[:4] == b"PK\x03\x04":
        return "docx"
    if data[:8] == _OLE2_SIGNATURE:
        # A real .docx is a zip; this is the legacy OLE2 container format - either a genuine
        # legacy .doc, or (far more likely for something with a .docx extension) a
        # password-protected .docx, since Office encrypts the whole package into an OLE2
        # wrapper rather than leaving it as a readable zip.
        raise UploadRejected(
            "password_protected", "This file is password-protected or an older .doc file. Remove the password, or save it as .docx, and try again."
        )
    raise UploadRejected("unsupported_file_type", "Only DOCX or PDF files are supported.")


def check_size(data: bytes) -> None:
    if len(data) > MAX_UPLOAD_BYTES:
        raise UploadRejected("file_too_large", "This file is larger than 5 MB. Try a smaller copy.")
    if len(data) == 0:
        raise UploadRejected("empty_file", "This file is empty.")


def validate_docx(path: Path, data: bytes) -> None:
    try:
        with zipfile.ZipFile(path) as archive:
            if "word/document.xml" not in archive.namelist():
                raise UploadRejected("invalid_docx", "This file could not be read. It may be damaged.")
    except zipfile.BadZipFile:
        raise UploadRejected("invalid_docx", "This file could not be read. It may be damaged.") from None

    try:
        pages = docx_page_count(path)
    except ConversionFailed as exc:
        raise UploadRejected(exc.code, exc.message) from None
    if pages > MAX_PAGES:
        raise UploadRejected("too_many_pages", f"This resume is longer than {MAX_PAGES} pages. Trim it and try again.")


def validate_pdf(path: Path, data: bytes) -> None:
    try:
        document = fitz.open(path)
    except Exception:
        raise UploadRejected("invalid_pdf", "This file could not be read as a PDF.") from None

    with document:
        if document.needs_pass:
            raise UploadRejected(
                "password_protected", "This file is password-protected. Remove the password and try again."
            )
        if document.page_count > MAX_PAGES:
            raise UploadRejected("too_many_pages", f"This resume is longer than {MAX_PAGES} pages. Trim it and try again.")
        text = "".join(page.get_text() for page in document)
        if not text.strip():
            raise UploadRejected(
                "unreadable_pdf",
                "No text could be read from this PDF. If it's a scanned image, upload a DOCX file instead.",
            )


def validate_upload(path: Path, data: bytes) -> str:
    """Runs every check in section 4's error-state list and returns the sniffed file type, or
    raises UploadRejected with the matching code."""
    check_size(data)
    file_type = sniff_file_type(data)
    if file_type == "docx":
        validate_docx(path, data)
    else:
        validate_pdf(path, data)
    return file_type
