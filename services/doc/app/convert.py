"""Shared LibreOffice-headless helpers (PRD 16.1). Used by validation.py (page-count checks on
upload) and export.py (M2-5: DOCX -> PDF so the export matches what was just edited)."""

import shutil
import subprocess
import tempfile
from pathlib import Path

import pymupdf as fitz

CONVERT_TIMEOUT_SECONDS = 60.0
_MACOS_DEFAULT_SOFFICE = "/Applications/LibreOffice.app/Contents/MacOS/soffice"


class ConversionFailed(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def soffice_path() -> str:
    found = shutil.which("soffice") or shutil.which("libreoffice")
    if found:
        return found
    if Path(_MACOS_DEFAULT_SOFFICE).exists():
        return _MACOS_DEFAULT_SOFFICE
    raise ConversionFailed("internal_error", "LibreOffice is not available on this machine.")


def docx_to_pdf_bytes(docx_path: Path) -> bytes:
    soffice = soffice_path()
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        try:
            result = subprocess.run(
                [
                    soffice,
                    "--headless",
                    "--norestore",
                    f"-env:UserInstallation=file://{tmp_dir / 'profile'}",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    str(tmp_dir),
                    str(docx_path),
                ],
                capture_output=True,
                timeout=CONVERT_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired:
            raise ConversionFailed("internal_error", "Converting this document timed out.") from None

        pdf_path = tmp_dir / f"{docx_path.stem}.pdf"
        if result.returncode != 0 or not pdf_path.exists():
            raise ConversionFailed("invalid_docx", "This document could not be converted to PDF.")
        return pdf_path.read_bytes()


def pdf_page_count(data: bytes) -> int:
    with fitz.open(stream=data, filetype="pdf") as document:
        return document.page_count


def docx_page_count(docx_path: Path) -> int:
    return pdf_page_count(docx_to_pdf_bytes(docx_path))
