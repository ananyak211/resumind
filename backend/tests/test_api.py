import io
import zipfile
from pathlib import Path
from typing import Any

import httpx2
import pytest
from docx import Document
from fastapi.testclient import TestClient
from msoffcrypto.format.ooxml import OOXMLFile

from app.api.auth import SupabaseTokenVerifier, User, get_token_verifier
from app.api.deps import AppServices
from app.api.errors import ApiError
from app.llm.client import LLMUnavailableError
from app.llm.fake import FakeLLMClient
from tests import docx_builders
from tests.conftest import AUTH_A, AUTH_B
from tests.scripted_llm import JD_TEXT

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ACCEPTED = {"p7": "Led the migration of the billing service to Python 3.11."}


def _docx_bytes(tmp_path: Path, build: Any = docx_builders.build_styled_resume) -> bytes:
    return build(tmp_path / "resume.docx").read_bytes()


def _upload(client: TestClient, data: bytes, headers: dict[str, str] = AUTH_A, name: str = "resume.docx") -> Any:
    return client.post("/resumes", files={"file": (name, data, DOCX)}, headers=headers)


def _error_code(response: Any) -> str:
    return response.json()["error"]["code"]


@pytest.fixture
def resume_id(client: TestClient, tmp_path: Path) -> str:
    return _upload(client, _docx_bytes(tmp_path)).json()["id"]


@pytest.fixture
def job_id(client: TestClient) -> str:
    return client.post("/jobs", json={"text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A).json()["job_id"]


@pytest.fixture
def suggestions_task(client: TestClient, resume_id: str, job_id: str) -> dict[str, Any]:
    accepted = client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A).json()
    return client.get(accepted["status_url"], headers=AUTH_A).json()


@pytest.fixture
def version(client: TestClient, resume_id: str, job_id: str, suggestions_task: dict[str, Any]) -> dict[str, Any]:
    body = {"resume_id": resume_id, "job_id": job_id, "changes": ACCEPTED}
    return client.post("/versions", json=body, headers=AUTH_A).json()


# --- POST /resumes -------------------------------------------------------------


def test_upload_returns_tree_with_confidences(client: TestClient, tmp_path: Path, services: AppServices) -> None:
    data = _docx_bytes(tmp_path)

    response = _upload(client, data)

    assert response.status_code == 201
    body = response.json()
    assert body["filename"] == "resume.docx"
    sections = body["tree"]["sections"]
    assert [s["type"] for s in sections] == ["other", "summary", "experience", "education", "skills", "projects"]
    assert all("confidence" in s and "needs_review" in s for s in sections)
    stored = services.repo.resume("user-a", body["id"])
    assert services.blobs.path(stored.blob_key).read_bytes() == data


def _encrypted_docx(tmp_path: Path) -> bytes:
    out = io.BytesIO()
    OOXMLFile(io.BytesIO(_docx_bytes(tmp_path))).encrypt("secret", out)
    return out.getvalue()


def _zip_without_document() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr("notes.txt", "hello")
    return buf.getvalue()


@pytest.mark.parametrize(
    ("make", "status", "code"),
    [
        (lambda tmp: b"PK\x03\x04" + b"\0" * (5 * 1024 * 1024), 413, "file_too_large"),
        (lambda tmp: b"%PDF-1.7\n...", 422, "invalid_pdf"),  # a PDF upload is now converted, not rejected outright
        (lambda tmp: bytes.fromhex("d0cf11e0a1b11ae1") + b"\0" * 512, 415, "unsupported_file_type"),  # legacy .doc
        (lambda tmp: _zip_without_document(), 415, "unsupported_file_type"),
        (_encrypted_docx, 422, "password_protected"),
        (lambda tmp: b"PK\x03\x04 truncated", 422, "invalid_docx"),
    ],
    ids=["too-large", "corrupt-pdf", "legacy-doc", "zip-not-docx", "password", "corrupt"],
)
def test_upload_rejections_have_clear_codes(
    client: TestClient, tmp_path: Path, services: AppServices, make: Any, status: int, code: str
) -> None:
    response = _upload(client, make(tmp_path))

    assert response.status_code == status
    assert _error_code(response) == code
    assert response.json()["error"]["message"]
    assert not (tmp_path / "blobs").exists() or not any((tmp_path / "blobs").iterdir())  # nothing stored


def test_exactly_five_megabytes_is_allowed_past_the_size_check(client: TestClient) -> None:
    response = _upload(client, b"PK\x03\x04" + b"\0" * (5 * 1024 * 1024 - 4))

    assert _error_code(response) != "file_too_large"


# --- PATCH /resumes/{id}/profile ----------------------------------------------


def test_profile_corrections_retype_and_confirm_sections(client: TestClient, tmp_path: Path) -> None:
    upload = _upload(client, _docx_bytes(tmp_path, docx_builders.build_ambiguous_resume)).json()
    flagged = next(s for s in upload["tree"]["sections"] if s["heading"] and s["heading"]["text"] == "Experience")
    assert flagged["needs_review"]  # experience without bullets

    response = client.patch(
        f"/resumes/{upload['id']}/profile",
        json={"sections": {flagged["id"]: {"confirmed": True}, "sec-p1": {"type": "summary", "confirmed": True}}},
        headers=AUTH_A,
    )

    assert response.status_code == 200
    sections = {s["id"]: s for s in response.json()["tree"]["sections"]}
    assert not sections[flagged["id"]]["needs_review"]
    assert sections["sec-p1"]["type"] == "summary" and not sections["sec-p1"]["needs_review"]
    assert [b["text"] for b in sections["sec-p1"]["blocks"]] == ["I believe in clear written goals."]


def test_profile_change_to_experience_groups_roles(client: TestClient, tmp_path: Path) -> None:
    upload = _upload(client, _docx_bytes(tmp_path, docx_builders.build_ambiguous_resume)).json()

    response = client.patch(
        f"/resumes/{upload['id']}/profile", json={"sections": {"sec-p1": {"type": "experience"}}}, headers=AUTH_A
    )

    section = next(s for s in response.json()["tree"]["sections"] if s["id"] == "sec-p1")
    assert section["blocks"] == [] and len(section["roles"]) == 1


def test_profile_rejects_unknown_sections(client: TestClient, resume_id: str) -> None:
    response = client.patch(
        f"/resumes/{resume_id}/profile", json={"sections": {"sec-nope": {"confirmed": True}}}, headers=AUTH_A
    )

    assert response.status_code == 422 and _error_code(response) == "invalid_correction"


def test_get_resume_returns_the_corrected_tree(client: TestClient, resume_id: str) -> None:
    client.patch(f"/resumes/{resume_id}/profile", json={"moves": {"p16": "sec-p13"}}, headers=AUTH_A)

    response = client.get(f"/resumes/{resume_id}", headers=AUTH_A)

    assert response.status_code == 200
    skills = next(s for s in response.json()["tree"]["sections"] if s["id"] == "sec-p13")
    assert [b["id"] for b in skills["blocks"]] == ["p14", "p16"]


def test_profile_corrections_accumulate(client: TestClient, resume_id: str) -> None:
    client.patch(f"/resumes/{resume_id}/profile", json={"moves": {"p16": "sec-p13"}}, headers=AUTH_A)
    client.patch(f"/resumes/{resume_id}/profile", json={"sections": {"sec-p13": {"confirmed": True}}}, headers=AUTH_A)
    response = client.patch(f"/resumes/{resume_id}/profile", json={"moves": {"p16": "sec-p15"}}, headers=AUTH_A)

    sections = {s["id"]: s for s in response.json()["tree"]["sections"]}
    assert [b["id"] for b in sections["sec-p15"]["blocks"]] == ["p16"]
    assert [b["id"] for b in sections["sec-p13"]["blocks"]] == ["p14"]


def test_confirming_a_section_keeps_its_earlier_type_change(client: TestClient, tmp_path: Path) -> None:
    upload = _upload(client, _docx_bytes(tmp_path, docx_builders.build_ambiguous_resume)).json()
    path = f"/resumes/{upload['id']}/profile"

    client.patch(path, json={"sections": {"sec-p1": {"type": "summary"}}}, headers=AUTH_A)
    response = client.patch(path, json={"sections": {"sec-p1": {"confirmed": True}}}, headers=AUTH_A)

    section = next(s for s in response.json()["tree"]["sections"] if s["id"] == "sec-p1")
    assert section["type"] == "summary" and not section["needs_review"]


def test_invalid_move_is_rejected_and_not_saved(client: TestClient, resume_id: str) -> None:
    response = client.patch(f"/resumes/{resume_id}/profile", json={"moves": {"p99": "sec-p13"}}, headers=AUTH_A)

    assert response.status_code == 422 and _error_code(response) == "invalid_correction"
    assert client.get(f"/resumes/{resume_id}", headers=AUTH_A).status_code == 200


# --- POST /jobs and GET /tasks -------------------------------------------------


def test_job_is_saved_and_requirements_come_from_the_task(client: TestClient, services: AppServices) -> None:
    response = client.post("/jobs", json={"text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A)

    assert response.status_code == 202
    accepted = response.json()
    task = client.get(accepted["status_url"], headers=AUTH_A).json()
    assert task["status"] == "succeeded" and task["kind"] == "jd_analysis"
    assert task["result"]["requirements"]["role_title"] == "Senior Backend Engineer"
    assert services.repo.job("user-a", accepted["job_id"]).analysis is not None


def test_short_job_description_is_rejected(client: TestClient) -> None:
    response = client.post("/jobs", json={"text": "Engineer wanted.", "company": "Acme Corp"}, headers=AUTH_A)

    assert response.status_code == 422 and _error_code(response) == "jd_too_short"


def test_failed_task_reports_a_code_without_details(client: TestClient, services: AppServices) -> None:
    services.transport = FakeLLMClient([LLMUnavailableError("LLM API error (status 500)")])

    accepted = client.post("/jobs", json={"text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A).json()
    task = client.get(accepted["status_url"], headers=AUTH_A).json()

    assert task["status"] == "failed"
    assert task["error"]["code"] == "llm_error"
    assert task["result"] is None


# --- POST /suggestions ---------------------------------------------------------


def test_suggestions_task_returns_suggestions_and_not_supported(suggestions_task: dict[str, Any]) -> None:
    assert suggestions_task["status"] == "succeeded"
    result = suggestions_task["result"]
    assert [s["bullet_id"] for s in result["suggestions"]] == ["p7"]
    assert "Kubernetes" in {r["text"] for r in result["not_supported"]}
    assert result["discarded"] == 2


# --- POST /versions and GET /versions/{id}/download ----------------------------


def test_version_exports_the_accepted_changes(
    client: TestClient, version: dict[str, Any], resume_id: str, services: AppServices
) -> None:
    assert version["change_set"] == ACCEPTED
    # p7 has a bold word, so the writer reports that inline formatting was flattened.
    assert [(w["block_id"], w["applied"]) for w in version["export_warnings"]] == [("p7", True)]

    download = client.get(version["download_url"], headers=AUTH_A)

    assert download.status_code == 200
    # The test services fixture's fake_pdf_converter passes the DOCX bytes through unchanged
    # (real conversion shells out to LibreOffice - see tests/conftest.py), so the content here
    # is still a real DOCX even though the response is served as "application/pdf"/".pdf".
    assert download.headers["content-type"] == "application/pdf"
    assert 'filename="resume-tailored.pdf"' in download.headers["content-disposition"]
    paragraphs = [p.text for p in Document(io.BytesIO(download.content)).paragraphs]
    assert paragraphs[7] == ACCEPTED["p7"]
    original = services.blobs.path(services.repo.resume("user-a", resume_id).blob_key)
    assert Document(str(original)).paragraphs[7].text == "Led migration of billing service to Python 3.11."


def test_a_pdf_conversion_failure_is_reported_clearly_and_nothing_is_saved(tmp_path: Path, llm: Any) -> None:
    from app.main import create_app
    from app.services.pdf_export import PdfExportError
    from app.storage.blobs import LocalBlobStore
    from app.storage.repository import InMemoryRepository
    from tests.conftest import FakeVerifier

    def failing_converter(docx_path: Path) -> bytes:
        raise PdfExportError("soffice is not available")

    services = AppServices(
        repo=InMemoryRepository(),
        blobs=LocalBlobStore(tmp_path / "blobs"),
        transport=llm.client,
        pdf_converter=failing_converter,
    )
    app = create_app(services)
    app.dependency_overrides[get_token_verifier] = FakeVerifier
    client = TestClient(app)

    resume_id = _upload(client, _docx_bytes(tmp_path)).json()["id"]
    job = client.post("/jobs", json={"text": JD_TEXT, "company": "Acme"}, headers=AUTH_A).json()
    client.get(job["status_url"], headers=AUTH_A)
    job_id = job["job_id"]
    client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A)

    response = client.post("/versions", json={"resume_id": resume_id, "job_id": job_id, "changes": {}}, headers=AUTH_A)

    assert response.status_code == 502
    assert _error_code(response) == "export_failed"
    assert services.repo.versions_for_owner("user-a") == []  # nothing was saved


def test_each_version_is_new_and_the_original_is_kept(
    client: TestClient, version: dict[str, Any], resume_id: str, job_id: str
) -> None:
    second = client.post(
        "/versions", json={"resume_id": resume_id, "job_id": job_id, "changes": {}}, headers=AUTH_A
    ).json()

    assert second["id"] != version["id"]
    first = Document(io.BytesIO(client.get(version["download_url"], headers=AUTH_A).content))
    assert first.paragraphs[7].text == ACCEPTED["p7"]


def test_version_authorship_defaults_to_ai(client: TestClient, version: dict[str, Any]) -> None:
    assert version["authorship"] == {"p7": "ai"}


def test_version_accepts_user_edited_text_marked_as_user_authored(
    client: TestClient, resume_id: str, job_id: str, suggestions_task: dict[str, Any]
) -> None:
    edited = {"p7": "Led the migration of billing to Python 3.11 and Kubernetes."}
    body = {"resume_id": resume_id, "job_id": job_id, "changes": edited, "authorship": {"p7": "user"}}

    response = client.post("/versions", json=body, headers=AUTH_A)

    assert response.status_code == 201
    version = response.json()
    assert version["change_set"] == edited
    assert version["authorship"] == {"p7": "user"}
    document = Document(io.BytesIO(client.get(version["download_url"], headers=AUTH_A).content))
    assert document.paragraphs[7].text == edited["p7"]


def test_user_authored_edit_still_requires_an_offered_bullet(
    client: TestClient, resume_id: str, job_id: str, suggestions_task: dict[str, Any]
) -> None:
    body = {
        "resume_id": resume_id,
        "job_id": job_id,
        "changes": {"p8": "Cut p95 latency by 90%."},
        "authorship": {"p8": "user"},
    }

    response = client.post("/versions", json=body, headers=AUTH_A)

    assert response.status_code == 422 and _error_code(response) == "change_not_suggested"


def test_version_requires_suggestions_first(client: TestClient, resume_id: str, job_id: str) -> None:
    response = client.post("/versions", json={"resume_id": resume_id, "job_id": job_id, "changes": ACCEPTED}, headers=AUTH_A)

    assert response.status_code == 409 and _error_code(response) == "no_suggestions"


@pytest.mark.parametrize(
    "changes",
    [{"p7": "Led the migration of billing to Python 3.11 and Kubernetes."}, {"p8": "Cut p95 latency by 90%."}],
    ids=["edited-suggestion", "never-suggested"],
)
def test_version_only_accepts_suggested_text(
    client: TestClient, resume_id: str, job_id: str, suggestions_task: dict[str, Any], changes: dict[str, str]
) -> None:
    response = client.post("/versions", json={"resume_id": resume_id, "job_id": job_id, "changes": changes}, headers=AUTH_A)

    assert response.status_code == 422 and _error_code(response) == "change_not_suggested"
    assert next(iter(changes.values())) not in response.text


# --- Authentication and authorization -------------------------------------------


ENDPOINTS = [
    ("post", "/resumes"),
    ("get", "/resumes/x"),
    ("patch", "/resumes/x/profile"),
    ("post", "/jobs"),
    ("post", "/suggestions"),
    ("post", "/versions"),
    ("get", "/versions/x/download"),
    ("get", "/tasks/x"),
]


@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
@pytest.mark.parametrize(
    ("headers", "code"),
    [({}, "not_authenticated"), ({"Authorization": "Basic abc"}, "not_authenticated"), ({"Authorization": "Bearer bad"}, "invalid_token")],
    ids=["no-header", "wrong-scheme", "bad-token"],
)
def test_every_endpoint_requires_a_valid_token(
    client: TestClient, method: str, path: str, headers: dict[str, str], code: str
) -> None:
    response = client.request(method, path, headers=headers)

    assert response.status_code == 401 and _error_code(response) == code


def test_other_users_cannot_see_or_use_your_records(
    client: TestClient, resume_id: str, job_id: str, version: dict[str, Any], suggestions_task: dict[str, Any]
) -> None:
    attempts = [
        client.get(f"/resumes/{resume_id}", headers=AUTH_B),
        client.patch(f"/resumes/{resume_id}/profile", json={"sections": {}}, headers=AUTH_B),
        client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_B),
        client.post("/versions", json={"resume_id": resume_id, "job_id": job_id, "changes": {}}, headers=AUTH_B),
        client.get(version["download_url"], headers=AUTH_B),
        client.get(f"/tasks/{suggestions_task['id']}", headers=AUTH_B),
    ]

    for response in attempts:
        assert response.status_code == 404, response.request.url
        assert _error_code(response) == "not_found"


def test_users_cannot_combine_their_resume_with_someone_elses_job(
    client: TestClient, tmp_path: Path, job_id: str
) -> None:
    own_resume = _upload(client, _docx_bytes(tmp_path), headers=AUTH_B).json()["id"]

    response = client.post("/suggestions", json={"resume_id": own_resume, "job_id": job_id}, headers=AUTH_B)

    assert response.status_code == 404


def test_token_present_but_auth_not_configured_is_503(services: AppServices) -> None:
    from app.main import create_app

    app = create_app(services)
    app.dependency_overrides[get_token_verifier] = lambda: None
    client = TestClient(app)

    assert client.get("/tasks/x").status_code == 401
    response = client.get("/tasks/x", headers=AUTH_A)
    assert response.status_code == 503 and _error_code(response) == "auth_not_configured"


# --- SupabaseTokenVerifier against a mocked Supabase Auth --------------------------


def _verifier(handler: Any) -> SupabaseTokenVerifier:
    return SupabaseTokenVerifier(
        "https://proj.supabase.co/", "anon-key", client=httpx2.Client(transport=httpx2.MockTransport(handler))
    )


def test_supabase_verifier_returns_the_user() -> None:
    seen: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(200, json={"id": "8f3c-user", "email": "x@example.com"})

    assert _verifier(handler).verify("jwt-token") == User(id="8f3c-user")
    assert str(seen[0].url) == "https://proj.supabase.co/auth/v1/user"
    assert seen[0].headers["authorization"] == "Bearer jwt-token"
    assert seen[0].headers["apikey"] == "anon-key"


@pytest.mark.parametrize("status", [401, 403])
def test_supabase_verifier_rejects_invalid_tokens(status: int) -> None:
    assert _verifier(lambda request: httpx2.Response(status, json={"msg": "bad jwt"})).verify("t") is None


def test_supabase_verifier_outage_is_503_not_401() -> None:
    with pytest.raises(ApiError) as excinfo:
        _verifier(lambda request: httpx2.Response(500)).verify("t")

    assert excinfo.value.status_code == 503 and excinfo.value.code == "auth_unavailable"


@pytest.mark.parametrize(
    ("token", "user"),
    [("dev-local", "dev-local"), ("dev-ana-2", "dev-ana-2"), ("dev-", None), ("local", None), ("dev-UPPER", None)],
)
def test_dev_verifier_accepts_only_dev_tokens(token: str, user: str | None) -> None:
    from app.api.auth import DevTokenVerifier

    result = DevTokenVerifier().verify(token)

    assert (result.id if result else None) == user


def test_dev_mode_is_off_unless_configured() -> None:
    from app.config import Settings

    assert Settings(_env_file=None).auth_mode == "supabase"  # type: ignore[call-arg]


# --- AnonymousTokenVerifier: AUTH_MODE=anonymous, the public no-signup product mode ------


@pytest.mark.parametrize(
    ("token", "user"),
    [
        ("a" * 16, "anon-" + "a" * 16),  # shortest accepted length
        ("550e8400-e29b-41d4-a716-446655440000", "anon-550e8400-e29b-41d4-a716-446655440000"),  # a real UUID
        ("a" * 15, None),  # one under the minimum length
        ("a" * 129, None),  # one over the maximum length
        ("has a space", None),
        ("", None),
    ],
)
def test_anonymous_verifier_accepts_only_safely_shaped_tokens(token: str, user: str | None) -> None:
    from app.api.auth import AnonymousTokenVerifier

    result = AnonymousTokenVerifier().verify(token)

    assert (result.id if result else None) == user


def test_anonymous_verifier_never_shares_an_id_with_dev_or_supabase_modes() -> None:
    """The anon- prefix means a client-generated anonymous id can never collide with a
    dev-<name> token or a Supabase user id, even if AUTH_MODE were ever switched."""
    from app.api.auth import AnonymousTokenVerifier

    assert AnonymousTokenVerifier().verify("x" * 16).id.startswith("anon-")


def test_get_token_verifier_dispatches_on_auth_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api.auth import AnonymousTokenVerifier, DevTokenVerifier, get_token_verifier
    from app.config import Settings, get_settings

    get_token_verifier.cache_clear()
    monkeypatch.setattr("app.api.auth.get_settings", lambda: Settings(auth_mode="anonymous", _env_file=None))  # type: ignore[call-arg]
    try:
        assert isinstance(get_token_verifier(), AnonymousTokenVerifier)
    finally:
        get_token_verifier.cache_clear()

    monkeypatch.setattr("app.api.auth.get_settings", lambda: Settings(auth_mode="dev", _env_file=None))  # type: ignore[call-arg]
    try:
        assert isinstance(get_token_verifier(), DevTokenVerifier)
    finally:
        get_token_verifier.cache_clear()
        monkeypatch.setattr("app.api.auth.get_settings", get_settings)
