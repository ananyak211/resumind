"""PDF resumes are converted to DOCX on upload so the rest of the pipeline never has to know
the resume was ever anything but a DOCX. See app/services/pdf_conversion.py."""

import io
from pathlib import Path

import pytest
from docx import Document
from fastapi.testclient import TestClient

from app.services.pdf_conversion import pdf_to_docx
from app.services.uploads import UploadRejected
from tests import pdf_builders
from tests.conftest import AUTH_A, AUTH_B

PDF = "application/pdf"


def _pdf_bytes(tmp_path: Path, name: str = "resume.pdf") -> bytes:
    return pdf_builders.build_text_pdf_resume(tmp_path / name).read_bytes()


# --- app/services/pdf_conversion.py directly ------------------------------------------------


def test_pdf_to_docx_produces_a_readable_docx_with_the_pdfs_text(tmp_path: Path) -> None:
    data = _pdf_bytes(tmp_path)

    docx_bytes = pdf_to_docx(data)

    document = Document(io.BytesIO(docx_bytes))
    text = "\n".join(p.text for p in document.paragraphs)
    assert "Jordan Lee" in text
    assert "Led migration of billing service to Python 3.11." in text


def test_pdf_to_docx_uses_a_compact_layout_so_a_dense_resume_still_fits_on_one_page(tmp_path: Path) -> None:
    """Word's blank-document defaults (1in+ margins, ~8pt space-after-paragraph, 1.08x line
    spacing) reflow 50+ short PDF-extracted lines onto two or three pages even when the source
    PDF was one page - this pins the tighter layout that fixes that (margins, font, spacing),
    not just that text comes through."""
    from docx.shared import Inches, Pt

    data = _pdf_bytes(tmp_path)

    document = Document(io.BytesIO(pdf_to_docx(data)))

    section = document.sections[0]
    assert section.top_margin <= Inches(0.5)
    assert section.left_margin <= Inches(0.5)
    normal = document.styles["Normal"]
    assert normal.font.name is not None  # an explicit font, not "whatever the renderer defaults to"
    assert normal.font.size <= Pt(11)
    for paragraph in document.paragraphs:
        assert paragraph.paragraph_format.space_after in (None, Pt(0))
        assert paragraph.paragraph_format.line_spacing in (None, 1.0)


def test_pdf_to_docx_rejects_a_password_protected_pdf(tmp_path: Path) -> None:
    data = pdf_builders.build_encrypted_pdf(tmp_path / "secret.pdf").read_bytes()

    with pytest.raises(UploadRejected) as excinfo:
        pdf_to_docx(data)
    assert excinfo.value.code == "password_protected"


def test_pdf_to_docx_rejects_a_pdf_with_no_extractable_text(tmp_path: Path) -> None:
    data = pdf_builders.build_image_only_pdf(tmp_path / "scanned.pdf").read_bytes()

    with pytest.raises(UploadRejected) as excinfo:
        pdf_to_docx(data)
    assert excinfo.value.code == "unreadable_pdf"


def test_pdf_to_docx_rejects_bytes_that_are_not_a_pdf() -> None:
    with pytest.raises(UploadRejected) as excinfo:
        pdf_to_docx(b"not a pdf at all")
    assert excinfo.value.code == "invalid_pdf"


# --- POST /resumes with a PDF -----------------------------------------------------------------


def test_uploading_a_pdf_resume_is_accepted_and_parsed(client: TestClient, tmp_path: Path) -> None:
    data = _pdf_bytes(tmp_path)

    response = client.post("/resumes", files={"file": ("resume.pdf", data, PDF)}, headers=AUTH_A)

    assert response.status_code == 201
    body = response.json()
    assert body["filename"] == "resume.docx"
    assert "Led migration of billing service to Python 3.11." in str(body["tree"])


def test_the_converted_resume_is_fetchable_like_any_other(client: TestClient, tmp_path: Path) -> None:
    data = _pdf_bytes(tmp_path)
    resume_id = client.post("/resumes", files={"file": ("resume.pdf", data, PDF)}, headers=AUTH_A).json()["id"]

    response = client.get(f"/resumes/{resume_id}", headers=AUTH_A)

    assert response.status_code == 200
    assert response.json()["id"] == resume_id


def test_uploading_a_password_protected_pdf_is_rejected(client: TestClient, tmp_path: Path) -> None:
    data = pdf_builders.build_encrypted_pdf(tmp_path / "secret.pdf").read_bytes()

    response = client.post("/resumes", files={"file": ("secret.pdf", data, PDF)}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "password_protected"


def test_uploading_a_scanned_pdf_with_no_text_is_rejected(client: TestClient, tmp_path: Path) -> None:
    data = pdf_builders.build_image_only_pdf(tmp_path / "scanned.pdf").read_bytes()

    response = client.post("/resumes", files={"file": ("scanned.pdf", data, PDF)}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unreadable_pdf"


def test_uploading_corrupt_pdf_bytes_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/resumes", files={"file": ("fake.pdf", b"%PDF-1.4\nthis is not a real pdf body", PDF)}, headers=AUTH_A
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_pdf"


def test_an_oversized_pdf_is_rejected_before_conversion_is_attempted(client: TestClient, tmp_path: Path) -> None:
    huge = b"%PDF-1.4\n" + b"0" * (26 * 1024 * 1024)

    response = client.post("/resumes", files={"file": ("big.pdf", huge, PDF)}, headers=AUTH_A)

    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_a_converted_pdf_resume_only_belongs_to_its_owner(client: TestClient, tmp_path: Path) -> None:
    data = _pdf_bytes(tmp_path)
    resume_id = client.post("/resumes", files={"file": ("resume.pdf", data, PDF)}, headers=AUTH_A).json()["id"]

    assert client.get(f"/resumes/{resume_id}", headers=AUTH_B).status_code == 404
