"""POST /parse - the HTTP surface the Next.js Inngest parse job actually calls."""

import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.docx_fixture import build_oversized_pdf
from tests.docx_fixture import build_sample_resume

client = TestClient(app)


def _soffice_available() -> bool:
    return bool(shutil.which("soffice")) or Path("/Applications/LibreOffice.app/Contents/MacOS/soffice").exists()


def test_health() -> None:
    assert client.get("/health").json() == {"status": "ok"}


def test_parses_a_real_docx_and_returns_content_json(tmp_path: Path) -> None:
    if not _soffice_available():
        pytest.skip("LibreOffice not available for page-count checking")
    path = build_sample_resume(tmp_path / "resume.docx")

    with open(path, "rb") as f:
        response = client.post(
            "/parse",
            files={"file": ("resume.docx", f, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "native"
    assert body["content"]["contact"]["name"] == "Jordan Lee"
    assert body["content"]["sections"][0]["heading"] == "EXPERIENCE"


def test_rejects_a_too_long_pdf_with_a_structured_error(tmp_path: Path) -> None:
    path = build_oversized_pdf(tmp_path / "long.pdf", pages=5)

    with open(path, "rb") as f:
        response = client.post("/parse", files={"file": ("long.pdf", f, "application/pdf")})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "too_many_pages"


def test_rejects_an_unsupported_file_type() -> None:
    response = client.post("/parse", files={"file": ("resume.txt", b"just plain text", "text/plain")})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unsupported_file_type"
