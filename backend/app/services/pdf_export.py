"""Converts an already-tailored DOCX to PDF for download.

Rule 4 (CLAUDE.md) requires edits to land inside the original file's existing paragraphs and
runs rather than regenerating the document from scratch - app/services/writing.py does that
part. This module never touches that text; it only renders the resulting DOCX to PDF, byte for
byte the same layout, via LibreOffice running headless. There is no reliable pure-Python DOCX ->
PDF converter that preserves the original's formatting, which is why this shells out rather than
using a library.
"""

import shutil
import subprocess
import tempfile
from pathlib import Path

from app.config import get_settings

_MACOS_DEFAULT = "/Applications/LibreOffice.app/Contents/MacOS/soffice"
CONVERT_TIMEOUT_SECONDS = 60.0


class PdfExportError(Exception):
    """The DOCX could not be converted to PDF. Never carries resume text - see its raise sites."""


def _soffice_path() -> str:
    configured = get_settings().libreoffice_path
    if configured:
        return configured
    found = shutil.which("soffice") or shutil.which("libreoffice")
    if found:
        return found
    if Path(_MACOS_DEFAULT).exists():
        return _MACOS_DEFAULT
    raise PdfExportError("soffice was not found on PATH, at the configured path, or at the default macOS location")


def docx_to_pdf(docx_path: str | Path) -> bytes:
    """Renders the DOCX at docx_path to PDF and returns the PDF bytes.

    Runs in an isolated temp profile dir (-env:UserInstallation) so concurrent conversions on
    the same machine never share - and corrupt - LibreOffice's user profile lock.
    """
    docx_path = Path(docx_path)
    soffice = _soffice_path()
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        profile_dir = tmp_dir / "profile"
        try:
            result = subprocess.run(
                [
                    soffice,
                    "--headless",
                    "--norestore",
                    f"-env:UserInstallation=file://{profile_dir}",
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
            raise PdfExportError("soffice timed out converting the document to PDF") from None
        except OSError:
            raise PdfExportError("soffice could not be started") from None

        pdf_path = tmp_dir / f"{docx_path.stem}.pdf"
        if result.returncode != 0 or not pdf_path.exists():
            raise PdfExportError(f"soffice exited {result.returncode} without producing a PDF")
        return pdf_path.read_bytes()
