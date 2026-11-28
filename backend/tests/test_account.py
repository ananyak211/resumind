"""DELETE /me: 'delete my data' must remove every row and file tied to the caller, locked
versions included — the lock rule (rule 5) blocks edits/overwrites, not account deletion."""

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api.deps import AppServices
from tests import docx_builders
from tests.conftest import AUTH_A, AUTH_B
from tests.scripted_llm import JD_TEXT

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ACCEPTED = {"p7": "Led the migration of the billing service to Python 3.11."}


def _docx_bytes(tmp_path: Path) -> bytes:
    return docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()


def _upload(client: TestClient, tmp_path: Path, headers: dict[str, str] = AUTH_A) -> str:
    return client.post("/resumes", files={"file": ("resume.docx", _docx_bytes(tmp_path), DOCX)}, headers=headers).json()["id"]


def _job(client: TestClient, headers: dict[str, str] = AUTH_A) -> str:
    accepted = client.post("/jobs", json={"text": JD_TEXT, "company": "Acme Corp"}, headers=headers).json()
    client.get(accepted["status_url"], headers=headers)
    return accepted["job_id"]


def _version(client: TestClient, resume_id: str, job_id: str, headers: dict[str, str] = AUTH_A) -> dict[str, Any]:
    client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=headers)
    body = {"resume_id": resume_id, "job_id": job_id, "changes": ACCEPTED}
    return client.post("/versions", json=body, headers=headers).json()


@pytest.fixture
def full_account(client: TestClient, tmp_path: Path) -> dict[str, Any]:
    """One resume, one job, one version — the whole cascade in one call."""
    resume_id = _upload(client, tmp_path)
    job_id = _job(client)
    version = _version(client, resume_id, job_id)
    return {"resume_id": resume_id, "job_id": job_id, "version": version}


def test_deleting_my_data_removes_the_resume_job_and_version(
    client: TestClient, full_account: dict[str, Any]
) -> None:
    response = client.delete("/me", headers=AUTH_A)

    assert response.status_code == 200
    body = response.json()
    assert body["resumes_deleted"] == 1
    assert body["jobs_deleted"] == 1
    assert body["versions_deleted"] == 1
    assert body["files_deleted"] >= 2  # master resume blob + export blob

    assert client.get(f"/resumes/{full_account['resume_id']}", headers=AUTH_A).status_code == 404
    assert client.get(f"/jobs/{full_account['job_id']}", headers=AUTH_A).status_code == 404
    assert client.get(f"/versions/{full_account['version']['id']}", headers=AUTH_A).status_code == 404
    assert client.get("/resumes", headers=AUTH_A).json() == []
    assert client.get("/versions", headers=AUTH_A).json() == []


def test_deleting_my_data_removes_the_files_from_blob_storage(
    client: TestClient, full_account: dict[str, Any], services: AppServices
) -> None:
    resume = services.repo.resume("user-a", full_account["resume_id"])
    blob_path = services.blobs.path(resume.blob_key)
    assert blob_path.exists()

    client.delete("/me", headers=AUTH_A)

    assert not blob_path.exists()


def test_deleting_my_data_removes_derived_caches(client: TestClient, full_account: dict[str, Any]) -> None:
    # Suggestions were generated for this resume/job as part of the `full_account` fixture;
    # a leftover cache entry would otherwise outlive the records it was derived from.
    suggestions_before = client.post(
        "/suggestions", json={"resume_id": full_account["resume_id"], "job_id": full_account["job_id"]}, headers=AUTH_A
    )
    assert suggestions_before.status_code == 202
    client.get(suggestions_before.json()["status_url"], headers=AUTH_A)  # let it finish

    client.delete("/me", headers=AUTH_A)

    # Re-requesting suggestions for ids that no longer exist must 404, not return a stale cache.
    response = client.post(
        "/suggestions", json={"resume_id": full_account["resume_id"], "job_id": full_account["job_id"]}, headers=AUTH_A
    )
    assert response.status_code == 404


def test_deleting_my_data_still_deletes_a_locked_version(client: TestClient, full_account: dict[str, Any]) -> None:
    """Rule 5 blocks edits/overwrites to a locked version; it does not block account deletion."""
    version_id = full_account["version"]["id"]
    locked = client.put(f"/versions/{version_id}/application-status", json={"status": "submitted"}, headers=AUTH_A)
    assert locked.json()["locked"] is True

    response = client.delete("/me", headers=AUTH_A)

    assert response.status_code == 200
    assert response.json()["versions_deleted"] == 1
    assert client.get(f"/versions/{version_id}", headers=AUTH_A).status_code == 404


def test_deleting_my_data_never_touches_another_users_data(
    client: TestClient, full_account: dict[str, Any], tmp_path: Path
) -> None:
    other_resume_id = _upload(client, tmp_path, headers=AUTH_B)

    response = client.delete("/me", headers=AUTH_A)

    assert response.json()["resumes_deleted"] == 1  # only user-a's resume
    assert client.get(f"/resumes/{other_resume_id}", headers=AUTH_B).status_code == 200


def test_deleting_my_data_requires_auth() -> None:
    from app.main import create_app

    client = TestClient(create_app())
    assert client.delete("/me").status_code in (401, 403)


def test_deleting_my_data_is_idempotent(client: TestClient, full_account: dict[str, Any]) -> None:
    first = client.delete("/me", headers=AUTH_A)
    second = client.delete("/me", headers=AUTH_A)

    assert first.status_code == 200 and second.status_code == 200
    assert second.json() == {
        "resumes_deleted": 0,
        "jobs_deleted": 0,
        "versions_deleted": 0,
        "tasks_deleted": 0,
        "files_deleted": 0,
    }


def test_deleting_my_data_with_no_data_at_all_is_a_no_op(client: TestClient) -> None:
    response = client.delete("/me", headers=AUTH_A)

    assert response.status_code == 200
    assert response.json() == {
        "resumes_deleted": 0,
        "jobs_deleted": 0,
        "versions_deleted": 0,
        "tasks_deleted": 0,
        "files_deleted": 0,
    }
