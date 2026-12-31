"""PRD section 4 error states: wrong type, too large, password-protected, empty, image-only,
and the 3-page limit (M1-1) for both formats."""

import shutil
from pathlib import Path

import pytest

from app.validation import MAX_PAGES, MAX_UPLOAD_BYTES, UploadRejected, validate_upload
from tests.docx_fixture import build_image_only_pdf, build_oversized_pdf, build_sample_resume


def _soffice_available() -> bool:
    return bool(shutil.which("soffice")) or Path("/Applications/LibreOffice.app/Contents/MacOS/soffice").exists()


def test_accepts_a_real_docx_within_the_page_limit(tmp_path: Path) -> None:
    if not _soffice_available():
        pytest.skip("LibreOffice not available for page-count checking")
    path = build_sample_resume(tmp_path / "resume.docx")

    file_type = validate_upload(path, path.read_bytes())

    assert file_type == "docx"


def test_accepts_a_real_pdf_within_the_page_limit(tmp_path: Path) -> None:
    import pymupdf as fitz

    path = tmp_path / "resume.pdf"
    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), "Jordan Lee - a short one-page resume.")
    document.save(str(path))
    document.close()

    file_type = validate_upload(path, path.read_bytes())

    assert file_type == "pdf"


def test_rejects_a_pdf_over_the_page_limit(tmp_path: Path) -> None:
    path = build_oversized_pdf(tmp_path / "long.pdf", pages=MAX_PAGES + 2)

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, path.read_bytes())

    assert excinfo.value.code == "too_many_pages"


def test_rejects_an_oversized_file(tmp_path: Path) -> None:
    path = tmp_path / "huge.pdf"
    data = b"%PDF-1.4\n" + b"0" * (MAX_UPLOAD_BYTES + 1)
    path.write_bytes(data)

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, data)

    assert excinfo.value.code == "file_too_large"


def test_rejects_an_empty_file(tmp_path: Path) -> None:
    path = tmp_path / "empty.pdf"
    path.write_bytes(b"")

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, b"")

    assert excinfo.value.code == "empty_file"


def test_rejects_an_unsupported_file_type(tmp_path: Path) -> None:
    path = tmp_path / "resume.exe"
    data = b"MZ\x90\x00\x03" + b"not a real executable, just wrong magic bytes"
    path.write_bytes(data)

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, data)

    assert excinfo.value.code == "unsupported_file_type"


def test_rejects_a_password_protected_docx(tmp_path: Path) -> None:
    """A password-protected .docx is an OLE2 container, not a zip - sniffed from magic bytes
    alone, before anything tries to actually open it as a DOCX."""
    path = tmp_path / "secret.docx"
    data = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 100
    path.write_bytes(data)

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, data)

    assert excinfo.value.code == "password_protected"


def test_rejects_a_corrupt_docx(tmp_path: Path) -> None:
    path = tmp_path / "corrupt.docx"
    data = b"PK\x03\x04" + b"this is not a real zip body"
    path.write_bytes(data)

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, data)

    assert excinfo.value.code == "invalid_docx"


def test_rejects_a_corrupt_pdf(tmp_path: Path) -> None:
    path = tmp_path / "corrupt.pdf"
    data = b"%PDF-1.4\nthis is not a real pdf body"
    path.write_bytes(data)

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, data)

    assert excinfo.value.code == "invalid_pdf"


def test_rejects_an_image_only_pdf(tmp_path: Path) -> None:
    path = build_image_only_pdf(tmp_path / "scanned.pdf")

    with pytest.raises(UploadRejected) as excinfo:
        validate_upload(path, path.read_bytes())

    assert excinfo.value.code == "unreadable_pdf"
