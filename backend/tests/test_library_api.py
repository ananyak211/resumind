"""GET /resumes, and the Resume Library's version endpoints (list, get, duplicate, application status)."""

import io
from pathlib import Path
from typing import Any

import pytest
from docx import Document
from fastapi.testclient import TestClient

from tests import docx_builders
from tests.conftest import AUTH_A, AUTH_B
from tests.scripted_llm import JD_TEXT

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ACCEPTED = {"p7": "Led the migration of the billing service to Python 3.11."}


def _docx_bytes(tmp_path: Path) -> bytes:
    return docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()


def _upload(client: TestClient, data: bytes, headers: dict[str, str] = AUTH_A) -> str:
    return client.post("/resumes", files={"file": ("jordan.docx", data, DOCX)}, headers=headers).json()["id"]


def _job(client: TestClient, company: str, headers: dict[str, str] = AUTH_A) -> str:
    accepted = client.post("/jobs", json={"text": JD_TEXT, "company": company}, headers=headers).json()
    client.get(accepted["status_url"], headers=headers)  # let the analysis task finish
    return accepted["job_id"]


def _version(client: TestClient, resume_id: str, job_id: str, headers: dict[str, str] = AUTH_A) -> dict[str, Any]:
    client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=headers)
    body = {"resume_id": resume_id, "job_id": job_id, "changes": ACCEPTED}
    return client.post("/versions", json=body, headers=headers).json()


def _code(response: Any) -> str:
    return response.json()["error"]["code"]


@pytest.fixture
def resume_id(client: TestClient, tmp_path: Path) -> str:
    return _upload(client, _docx_bytes(tmp_path))


@pytest.fixture
def job_id(client: TestClient) -> str:
    return _job(client, "Acme Corp")


@pytest.fixture
def version(client: TestClient, resume_id: str, job_id: str) -> dict[str, Any]:
    return _version(client, resume_id, job_id)


# --- GET /resumes ---------------------------------------------------------------------


def test_list_resumes_returns_only_the_users_own_master_resumes(
    client: TestClient, resume_id: str, tmp_path: Path
) -> None:
    other_user_resume = _upload(client, _docx_bytes(tmp_path), headers=AUTH_B)

    response = client.get("/resumes", headers=AUTH_A)

    assert response.status_code == 200
    ids = [r["id"] for r in response.json()]
    assert ids == [resume_id]
    assert other_user_resume not in ids
    assert response.json()[0]["filename"] == "jordan.docx"


def test_list_resumes_is_empty_for_a_fresh_user(client: TestClient) -> None:
    assert client.get("/resumes", headers=AUTH_A).json() == []


# --- GET /versions (the library table) -------------------------------------------------


def test_library_row_has_company_role_and_change_count(client: TestClient, version: dict[str, Any]) -> None:
    response = client.get("/versions", headers=AUTH_A)

    assert response.status_code == 200
    rows = response.json()
    assert len(rows) == 1
    row = rows[0]
    assert row["id"] == version["id"]
    assert row["company"] == "Acme Corp"
    assert row["role_title"] == "Senior Backend Engineer"
    assert row["resume_filename"] == "jordan.docx"
    assert row["accepted_changes"] == 1
    assert row["application_status"] == "none"
    assert row["download_url"] == f"/versions/{version['id']}/download"


def test_library_lists_newest_first_and_only_the_owners_versions(
    client: TestClient, resume_id: str, tmp_path: Path
) -> None:
    job_a = _job(client, "Alpha Inc")
    v1 = _version(client, resume_id, job_a)
    job_b = _job(client, "Beta LLC")
    v2 = _version(client, resume_id, job_b)
    other_resume = _upload(client, _docx_bytes(tmp_path), headers=AUTH_B)
    other_job = _job(client, "Someone Else Co", headers=AUTH_B)
    _version(client, other_resume, other_job, headers=AUTH_B)

    rows = client.get("/versions", headers=AUTH_A).json()

    assert [r["id"] for r in rows] == [v2["id"], v1["id"]]
    assert {r["company"] for r in rows} == {"Alpha Inc", "Beta LLC"}


def test_library_is_empty_before_any_export(client: TestClient) -> None:
    assert client.get("/versions", headers=AUTH_A).json() == []


# --- GET /versions/{id} ----------------------------------------------------------------


def test_get_version_returns_the_full_record(client: TestClient, version: dict[str, Any]) -> None:
    response = client.get(f"/versions/{version['id']}", headers=AUTH_A)

    assert response.status_code == 200
    assert response.json() == version


def test_get_version_404s_for_another_user(client: TestClient, version: dict[str, Any]) -> None:
    assert client.get(f"/versions/{version['id']}", headers=AUTH_B).status_code == 404


# --- POST /versions/{id}/duplicate -------------------------------------------------------


def test_duplicate_creates_an_independent_copy(client: TestClient, version: dict[str, Any]) -> None:
    response = client.post(f"/versions/{version['id']}/duplicate", headers=AUTH_A)

    assert response.status_code == 201
    copy = response.json()
    assert copy["id"] != version["id"]
    assert copy["change_set"] == version["change_set"]
    assert copy["authorship"] == version["authorship"]
    assert copy["application_status"] == "none"
    assert copy["download_url"] != version["download_url"]

    # Both are independently downloadable, with the same text content. (Not a byte-for-byte
    # comparison: two independent DOCX saves of identical content aren't guaranteed to be
    # byte-identical, e.g. if python-docx ever starts stamping core-properties timestamps.)
    original_doc = Document(io.BytesIO(client.get(version["download_url"], headers=AUTH_A).content))
    copy_doc = Document(io.BytesIO(client.get(copy["download_url"], headers=AUTH_A).content))
    assert [p.text for p in original_doc.paragraphs] == [p.text for p in copy_doc.paragraphs]

    rows = client.get("/versions", headers=AUTH_A).json()
    assert {r["id"] for r in rows} == {version["id"], copy["id"]}


def test_duplicating_a_locked_version_starts_unlocked(client: TestClient, version: dict[str, Any]) -> None:
    """Rule 5's escape hatch: you can't edit a locked version, but duplicating it always works
    and the copy is a fresh, independent, unlocked record."""
    client.put(f"/versions/{version['id']}/application-status", json={"status": "submitted"}, headers=AUTH_A)

    response = client.post(f"/versions/{version['id']}/duplicate", headers=AUTH_A)

    assert response.status_code == 201
    copy = response.json()
    assert copy["application_status"] == "none"
    assert copy["locked"] is False


def test_duplicate_404s_for_another_user(client: TestClient, version: dict[str, Any]) -> None:
    assert client.post(f"/versions/{version['id']}/duplicate", headers=AUTH_B).status_code == 404


# --- PUT /versions/{id}/application-status ------------------------------------------------


def test_marking_a_version_submitted_shows_up_in_the_library(client: TestClient, version: dict[str, Any]) -> None:
    response = client.put(f"/versions/{version['id']}/application-status", json={"status": "submitted"}, headers=AUTH_A)

    assert response.status_code == 200
    assert response.json()["application_status"] == "submitted"
    row = client.get("/versions", headers=AUTH_A).json()[0]
    assert row["application_status"] == "submitted"


def test_submitting_locks_the_version(client: TestClient, version: dict[str, Any]) -> None:
    assert version["locked"] is False

    response = client.put(f"/versions/{version['id']}/application-status", json={"status": "submitted"}, headers=AUTH_A)

    assert response.json()["locked"] is True
    row = client.get("/versions", headers=AUTH_A).json()[0]
    assert row["locked"] is True


def test_application_status_rejects_an_unknown_value(client: TestClient, version: dict[str, Any]) -> None:
    response = client.put(
        f"/versions/{version['id']}/application-status", json={"status": "interviewing"}, headers=AUTH_A
    )

    assert response.status_code == 422


def test_application_status_404s_for_another_user(client: TestClient, version: dict[str, Any]) -> None:
    response = client.put(
        f"/versions/{version['id']}/application-status", json={"status": "submitted"}, headers=AUTH_B
    )

    assert response.status_code == 404


# --- Rule 5: a locked version cannot be edited or overwritten ------------------------------


def _lock(client: TestClient, version_id: str) -> None:
    response = client.put(f"/versions/{version_id}/application-status", json={"status": "submitted"}, headers=AUTH_A)
    assert response.status_code == 200 and response.json()["locked"] is True


@pytest.mark.parametrize("requested_status", ["submitted", "none"])
def test_modifying_a_locked_version_is_refused(client: TestClient, version: dict[str, Any], requested_status: str) -> None:
    _lock(client, version["id"])

    response = client.put(
        f"/versions/{version['id']}/application-status", json={"status": requested_status}, headers=AUTH_A
    )

    assert response.status_code == 423
    assert _code(response) == "version_locked"
    assert "duplicate" in response.json()["error"]["message"].lower()


def test_locked_version_stays_locked_after_a_refused_attempt(client: TestClient, version: dict[str, Any]) -> None:
    """The refused call must not have silently applied anyway."""
    _lock(client, version["id"])

    client.put(f"/versions/{version['id']}/application-status", json={"status": "none"}, headers=AUTH_A)

    assert client.get(f"/versions/{version['id']}", headers=AUTH_A).json()["locked"] is True
    row = client.get("/versions", headers=AUTH_A).json()[0]
    assert row["locked"] is True and row["application_status"] == "submitted"


def test_locked_version_content_was_never_touched_by_the_refused_attempt(
    client: TestClient, version: dict[str, Any]
) -> None:
    before = client.get(f"/versions/{version['id']}", headers=AUTH_A).json()
    _lock(client, version["id"])

    client.put(f"/versions/{version['id']}/application-status", json={"status": "none"}, headers=AUTH_A)

    after = client.get(f"/versions/{version['id']}", headers=AUTH_A).json()
    assert after["change_set"] == before["change_set"]
    assert after["authorship"] == before["authorship"]
    assert after["download_url"] == before["download_url"]


def test_read_access_to_a_locked_version_is_unaffected(client: TestClient, version: dict[str, Any]) -> None:
    """Locking blocks mutation, never reading: get, list, preview-data, and download all still work."""
    _lock(client, version["id"])

    assert client.get(f"/versions/{version['id']}", headers=AUTH_A).status_code == 200
    assert client.get("/versions", headers=AUTH_A).status_code == 200
    assert client.get(version["download_url"], headers=AUTH_A).status_code == 200


# --- Company required on job creation -------------------------------------------------


def test_company_is_required_when_adding_a_job(client: TestClient) -> None:
    response = client.post("/jobs", json={"text": JD_TEXT, "company": "   "}, headers=AUTH_A)

    assert response.status_code == 422 and _code(response) == "company_required"


def test_company_name_length_is_capped(client: TestClient) -> None:
    response = client.post("/jobs", json={"text": JD_TEXT, "company": "x" * 201}, headers=AUTH_A)

    assert response.status_code == 422 and _code(response) == "company_too_long"


def test_job_response_includes_company_and_role_title(client: TestClient, job_id: str) -> None:
    job = client.get(f"/jobs/{job_id}", headers=AUTH_A).json()

    assert job["company"] == "Acme Corp"
    assert job["role_title"] == "Senior Backend Engineer"


# --- Authentication -------------------------------------------------------------------

ENDPOINTS = [
    ("get", "/resumes"),
    ("get", "/versions"),
    ("get", "/versions/x"),
    ("post", "/versions/x/duplicate"),
    ("put", "/versions/x/application-status"),
]


@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
def test_library_endpoints_require_a_token(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, path).status_code == 401
