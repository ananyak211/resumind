"""Unit tests for app/services/pdf_export.py - the DOCX -> PDF conversion used for download.

Most of the app's test suite stubs this out (see tests/conftest.py's fake_pdf_converter) so it
doesn't depend on LibreOffice being installed. These tests exercise the real thing directly,
since this module is exactly where that real behavior needs to be verified.
"""

from pathlib import Path

import pytest

from app.config import Settings
from app.services.pdf_export import PdfExportError, docx_to_pdf
from tests import docx_builders


def test_converts_a_real_docx_to_pdf_bytes(tmp_path: Path) -> None:
    docx_path = docx_builders.build_styled_resume(tmp_path / "resume.docx")

    pdf_bytes = docx_to_pdf(docx_path)

    assert pdf_bytes.startswith(b"%PDF-")


def test_raises_a_clear_error_for_a_missing_document(tmp_path: Path) -> None:
    with pytest.raises(PdfExportError):
        docx_to_pdf(tmp_path / "does-not-exist.docx")


def test_raises_a_clear_error_when_soffice_cannot_be_found(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.pdf_export.get_settings", lambda: Settings(libreoffice_path="/no/such/binary", _env_file=None))  # type: ignore[call-arg]
    docx_path = docx_builders.build_styled_resume(tmp_path / "resume.docx")

    with pytest.raises(PdfExportError):
        docx_to_pdf(docx_path)


def test_honors_an_explicitly_configured_soffice_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import shutil

    real_soffice = shutil.which("soffice") or "/Applications/LibreOffice.app/Contents/MacOS/soffice"
    if not Path(real_soffice).exists():
        pytest.skip("no soffice available in this environment to point the configured path at")
    monkeypatch.setattr("app.services.pdf_export.get_settings", lambda: Settings(libreoffice_path=real_soffice, _env_file=None))  # type: ignore[call-arg]
    docx_path = docx_builders.build_styled_resume(tmp_path / "resume.docx")

    pdf_bytes = docx_to_pdf(docx_path)

    assert pdf_bytes.startswith(b"%PDF-")
