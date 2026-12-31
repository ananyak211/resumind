"""POST /export-docx, /export-pdf, /render-template - the HTTP surface Module 2 calls."""

import base64
import io
import json
import shutil
from pathlib import Path

import pytest
from docx import Document
from fastapi.testclient import TestClient

from app.main import app
from tests.docx_fixture import build_sample_resume

client = TestClient(app)


def _soffice_available() -> bool:
    return bool(shutil.which("soffice")) or Path("/Applications/LibreOffice.app/Contents/MacOS/soffice").exists()


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_export_docx_round_trip_with_no_changes(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")

    with open(path, "rb") as f:
        response = client.post("/export-docx", files={"file": ("resume.docx", f, "application/octet-stream")}, data={"changes": "[]"})

    assert response.status_code == 200
    body = response.json()
    assert body["warnings"] == []
    assert body["fidelity"]["pages_before"] == body["fidelity"]["pages_after"]
    assert body["fidelity"]["changed"] is False

    import io

    Document(io.BytesIO(base64.b64decode(body["docx_base64"])))  # just confirm it decodes as a real docx


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_export_docx_applies_a_real_change(tmp_path: Path) -> None:
    import io

    path = build_sample_resume(tmp_path / "resume.docx")

    with open(path, "rb") as f:
        response = client.post(
            "/export-docx",
            files={"file": ("resume.docx", f, "application/octet-stream")},
            data={"changes": json.dumps([{"paragraph": 4, "text": "A brand new bullet."}])},
        )

    body = response.json()
    exported = Document(io.BytesIO(base64.b64decode(body["docx_base64"])))
    assert exported.paragraphs[4].text == "A brand new bullet."


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_export_pdf_converts_a_docx(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")

    with open(path, "rb") as f:
        response = client.post("/export-pdf", files={"file": ("resume.docx", f, "application/octet-stream")})

    assert response.status_code == 200
    body = response.json()
    assert body["pages"] == 1
    assert base64.b64decode(body["pdf_base64"]).startswith(b"%PDF-")


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_render_template_returns_docx_and_pdf_forms() -> None:
    content = {
        "contact": {"name": "Jordan Lee", "email": "", "phone": "", "location": "", "links": []},
        "sections": [],
    }

    docx_response = client.post("/render-template", json={"content": content, "template": "compact", "format": "docx"})
    pdf_response = client.post("/render-template", json={"content": content, "template": "compact", "format": "pdf"})

    assert docx_response.status_code == 200 and docx_response.json()["docx_base64"]
    assert pdf_response.status_code == 200 and pdf_response.json()["pdf_base64"]


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_render_cover_letter_returns_docx_and_pdf_forms() -> None:
    body = {
        "contact_name": "Jordan Lee",
        "contact_line": "jordan@example.com",
        "body_paragraphs": ["Dear Hiring Manager,", "I'd love to join your team."],
        "format": "docx",
    }

    docx_response = client.post("/render-cover-letter", json=body)
    pdf_response = client.post("/render-cover-letter", json={**body, "format": "pdf"})

    assert docx_response.status_code == 200 and docx_response.json()["docx_base64"]
    assert pdf_response.status_code == 200 and pdf_response.json()["pdf_base64"]


@pytest.mark.skipif(not _soffice_available(), reason="LibreOffice not available")
def test_render_cover_letter_reads_font_from_an_original_docx(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")
    # build_sample_resume doesn't set an explicit font (it inherits Word's unwritten default),
    # so set one explicitly here - otherwise this test can't tell "read the master's font"
    # apart from "fell back to the default", since both would read back as the same name.
    original = Document(str(path))
    original.styles["Normal"].font.name = "Georgia"
    original.save(str(path))
    original_b64 = base64.b64encode(path.read_bytes()).decode("ascii")

    response = client.post(
        "/render-cover-letter",
        json={
            "contact_name": "Jordan Lee",
            "contact_line": "",
            "body_paragraphs": ["Body."],
            "original_docx_base64": original_b64,
            "format": "docx",
        },
    )

    assert response.status_code == 200
    exported = Document(io.BytesIO(base64.b64decode(response.json()["docx_base64"])))
    assert exported.styles["Normal"].font.name == "Georgia"


def test_ats_risks_route_scans_a_real_docx(tmp_path: Path) -> None:
    path = build_sample_resume(tmp_path / "resume.docx")

    with open(path, "rb") as f:
        response = client.post("/ats-risks", files={"file": ("resume.docx", f, "application/octet-stream")})

    assert response.status_code == 200
    body = response.json()
    assert body == {"has_tables": False, "has_images": False, "has_header_footer_content": False}
