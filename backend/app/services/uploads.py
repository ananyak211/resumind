"""Decide whether uploaded bytes are a DOCX we can work with, from content not filename.

A PDF upload is converted to DOCX first (see app/services/pdf_conversion.py) so everything
downstream of upload — parsing, rewriting, in-place export — only ever handles one format.
"""

import io
import zipfile

from docx import Document

ZIP_MAGIC = b"PK\x03\x04"
OLE_MAGIC = bytes.fromhex("d0cf11e0a1b11ae1")  # legacy .doc, or an encrypted Office file
ENCRYPTION_STREAM = "EncryptionInfo".encode("utf-16-le")
PDF_MAGIC = b"%PDF"


class UploadRejected(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def normalize_upload(data: bytes, max_bytes: int) -> bytes:
    """Returns DOCX bytes ready for validate_docx/parse_docx, converting a PDF first."""
    if len(data) > max_bytes:
        raise UploadRejected(413, "file_too_large", f"The file is larger than {max_bytes // (1024 * 1024)} MB.")
    if data.startswith(PDF_MAGIC):
        from app.services.pdf_conversion import pdf_to_docx

        data = pdf_to_docx(data)
    validate_docx(data, max_bytes)
    return data


def validate_docx(data: bytes, max_bytes: int) -> None:
    if len(data) > max_bytes:
        raise UploadRejected(413, "file_too_large", f"The file is larger than {max_bytes // (1024 * 1024)} MB.")
    if data.startswith(OLE_MAGIC):
        if ENCRYPTION_STREAM in data:
            raise UploadRejected(422, "password_protected", "The file is password-protected. Remove the password and upload it again.")
        raise UploadRejected(415, "unsupported_file_type", "Old .doc files are not supported. Save the file as .docx.")
    if not data.startswith(ZIP_MAGIC):
        raise UploadRejected(415, "unsupported_file_type", "Only .docx files are supported.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if "word/document.xml" not in archive.namelist():
                raise UploadRejected(415, "unsupported_file_type", "Only .docx files are supported.")
        document = Document(io.BytesIO(data))
    except UploadRejected:
        raise
    except Exception:
        raise UploadRejected(422, "invalid_docx", "The file could not be read as a Word document.") from None
    if not _has_text(document):
        raise UploadRejected(
            422,
            "empty_resume",
            "No text could be found in this file. If it's a scanned image, upload a text-based Word or PDF file instead.",
        )


def _has_text(document: Document) -> bool:
    if any(p.text.strip() for p in document.paragraphs):
        return True
    return any(cell.text.strip() for table in document.tables for row in table.rows for cell in row.cells)
