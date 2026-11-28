from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api.deps import AppServices
from app.storage.repository import JobRecord
from tests import docx_builders
from tests.conftest import AUTH_A, AUTH_B
from tests.scripted_llm import JD_TEXT, ScriptedLLM

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
SECRET = "ZEBRA-4471"  # stands in for user-authored text that must never reach the LLM


@pytest.fixture
def resume_id(client: TestClient, tmp_path: Path) -> str:
    data = docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()
    return client.post("/resumes", files={"file": ("resume.docx", data, DOCX)}, headers=AUTH_A).json()["id"]


@pytest.fixture
def job_id(client: TestClient) -> str:
    return client.post("/jobs", json={"text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A).json()["job_id"]


def _code(response: Any) -> str:
    return response.json()["error"]["code"]


def _evidence(client: TestClient, resume_id: str, job_id: str) -> dict[str, Any]:
    accepted = client.post(f"/resumes/{resume_id}/jobs/{job_id}/evidence", headers=AUTH_A).json()
    task = client.get(accepted["status_url"], headers=AUTH_A).json()
    assert task["status"] == "succeeded", task
    return task["result"]


def _item(view: dict[str, Any], requirement_id: str) -> dict[str, Any]:
    return next(i for i in view["items"] if i["requirement"]["id"] == requirement_id)


# --- POST /jobs length limits -------------------------------------------------------


def test_jd_over_15000_characters_is_rejected(client: TestClient) -> None:
    response = client.post("/jobs", json={"text": "x" * 15_001, "company": "Acme Corp"}, headers=AUTH_A)

    assert response.status_code == 422 and _code(response) == "jd_too_long"


def test_jd_of_exactly_15000_characters_is_accepted(client: TestClient) -> None:
    assert client.post("/jobs", json={"text": "x" * 15_000, "company": "Acme Corp"}, headers=AUTH_A).status_code == 202


# --- GET /jobs/{id} and PATCH /jobs/{id}/requirements ------------------------------------


def test_job_lists_requirements_with_categories(client: TestClient, job_id: str) -> None:
    job = client.get(f"/jobs/{job_id}", headers=AUTH_A).json()

    assert job["ready"] is True
    by_id = {r["id"]: r for r in job["requirements"]}
    assert by_id["required_skills.1"] == {"id": "required_skills.1", "text": "Strong Python", "category": "required", "source": "jd"}
    assert by_id["preferred_skills.0"]["category"] == "preferred"
    assert by_id["responsibilities.0"]["category"] == "responsibility"
    assert by_id["tools.2"]["category"] == "tool"


def test_user_can_remove_and_add_requirements(client: TestClient, job_id: str) -> None:
    response = client.patch(
        f"/jobs/{job_id}/requirements",
        json={"remove": ["preferred_skills.1"], "add": ["  Mentoring   junior engineers "]},
        headers=AUTH_A,
    )

    assert response.status_code == 200
    requirements = response.json()["requirements"]
    assert "preferred_skills.1" not in {r["id"] for r in requirements}
    assert requirements[-1] == {"id": "user.0", "text": "Mentoring junior engineers", "category": "added", "source": "user"}


def test_added_requirement_ids_are_never_reused(client: TestClient, job_id: str) -> None:
    path = f"/jobs/{job_id}/requirements"
    client.patch(path, json={"add": ["Mentoring"]}, headers=AUTH_A)
    client.patch(path, json={"remove": ["user.0"]}, headers=AUTH_A)

    response = client.patch(path, json={"add": ["Mentoring"]}, headers=AUTH_A)

    assert response.json()["requirements"][-1]["id"] == "user.1"


@pytest.mark.parametrize(
    ("body", "code"),
    [
        ({"remove": ["tools.99"]}, "unknown_requirement"),
        ({"add": ["   "]}, "empty_requirement"),
        ({"add": ["x" * 201]}, "requirement_too_long"),
        ({"add": ["strong python"]}, "duplicate_requirement"),
        ({"add": ["Go", "go"]}, "duplicate_requirement"),
        ({"add": [f"Skill {i}" for i in range(100)]}, "too_many_requirements"),
    ],
)
def test_invalid_requirement_edits_are_rejected(client: TestClient, job_id: str, body: dict[str, Any], code: str) -> None:
    response = client.patch(f"/jobs/{job_id}/requirements", json=body, headers=AUTH_A)

    assert response.status_code == 422 and _code(response) == code
    assert len(client.get(f"/jobs/{job_id}", headers=AUTH_A).json()["requirements"]) == 12  # unchanged


def test_requirements_cannot_be_edited_before_analysis(client: TestClient, services: AppServices) -> None:
    job = services.repo.add_job(JobRecord(owner_id="user-a", resume_id="resume-a", text=JD_TEXT))

    response = client.patch(f"/jobs/{job.id}/requirements", json={"add": ["Go"]}, headers=AUTH_A)

    assert response.status_code == 409 and _code(response) == "job_not_ready"


# --- Evidence -------------------------------------------------------------------------


def test_evidence_labels_each_requirement_with_supporting_lines(client: TestClient, resume_id: str, job_id: str) -> None:
    view = _evidence(client, resume_id, job_id)

    assert view["mapped"] is True and len(view["items"]) == 12
    python = _item(view, "required_skills.1")
    assert python["status"] == "matched"
    assert python["supporting"] == [
        {"bullet_id": "p7", "text": "Led migration of billing service to Python 3.11."},
        {"bullet_id": "p14", "text": "Python, FastAPI, PostgreSQL"},
    ]
    assert _item(view, "required_skills.3")["status"] == "rephrasable"
    kubernetes = _item(view, "preferred_skills.0")
    assert kubernetes["status"] == "not_supported" and kubernetes["supporting"] == []
    assert client.get(f"/resumes/{resume_id}/jobs/{job_id}/evidence", headers=AUTH_A).json() == view


def test_evidence_before_mapping_is_all_unchecked(client: TestClient, resume_id: str, job_id: str) -> None:
    view = client.get(f"/resumes/{resume_id}/jobs/{job_id}/evidence", headers=AUTH_A).json()

    assert view["mapped"] is False
    assert {i["status"] for i in view["items"]} == {"unchecked"}


def test_added_requirement_is_unchecked_until_mapped_again(
    client: TestClient, resume_id: str, job_id: str, llm: ScriptedLLM
) -> None:
    _evidence(client, resume_id, job_id)
    client.patch(f"/jobs/{job_id}/requirements", json={"add": ["Incident response"]}, headers=AUTH_A)

    view = client.get(f"/resumes/{resume_id}/jobs/{job_id}/evidence", headers=AUTH_A).json()
    assert _item(view, "user.0")["status"] == "unchecked"
    assert _item(view, "required_skills.1")["status"] == "matched"  # earlier results stay

    remapped = _evidence(client, resume_id, job_id)
    assert _item(remapped, "user.0")["status"] == "not_supported"
    assert "[user.0] Incident response" in llm.client.prompts[-1]


# --- User statements --------------------------------------------------------------------


def test_user_statement_is_stored_verbatim_for_unsupported_requirements(
    client: TestClient, resume_id: str, job_id: str
) -> None:
    _evidence(client, resume_id, job_id)

    response = client.put(
        f"/resumes/{resume_id}/jobs/{job_id}/statements",
        json={"statements": {"preferred_skills.0": "  Ran our team's Kubernetes upgrade to 1.29.  "}},
        headers=AUTH_A,
    )

    assert response.status_code == 200
    statement = _item(response.json(), "preferred_skills.0")["statement"]
    assert statement == {"text": "Ran our team's Kubernetes upgrade to 1.29.", "author": "user"}


def test_empty_statement_removes_it(client: TestClient, resume_id: str, job_id: str) -> None:
    _evidence(client, resume_id, job_id)
    path = f"/resumes/{resume_id}/jobs/{job_id}/statements"
    client.put(path, json={"statements": {"preferred_skills.0": "Did it."}}, headers=AUTH_A)

    response = client.put(path, json={"statements": {"preferred_skills.0": "  "}}, headers=AUTH_A)

    assert _item(response.json(), "preferred_skills.0")["statement"] is None


@pytest.mark.parametrize(
    ("requirement_id", "text", "code"),
    [
        ("required_skills.1", "I know Python.", "requirement_supported"),
        ("tools.99", "Anything.", "unknown_requirement"),
        ("preferred_skills.0", "x" * 501, "statement_too_long"),
    ],
)
def test_invalid_statements_are_rejected(
    client: TestClient, resume_id: str, job_id: str, requirement_id: str, text: str, code: str
) -> None:
    _evidence(client, resume_id, job_id)

    response = client.put(
        f"/resumes/{resume_id}/jobs/{job_id}/statements", json={"statements": {requirement_id: text}}, headers=AUTH_A
    )

    assert response.status_code == 422 and _code(response) == code


def test_user_statements_never_reach_the_llm(client: TestClient, resume_id: str, job_id: str, llm: ScriptedLLM) -> None:
    _evidence(client, resume_id, job_id)
    client.put(
        f"/resumes/{resume_id}/jobs/{job_id}/statements",
        json={"statements": {"preferred_skills.0": f"Ran Kubernetes {SECRET}"}},
        headers=AUTH_A,
    )

    _evidence(client, resume_id, job_id)
    client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A)

    assert llm.client.calls > 3
    assert all(SECRET not in prompt for prompt in llm.client.prompts)


# --- Suggestions use the edited list -------------------------------------------------------


def _suggest(client: TestClient, resume_id: str, job_id: str) -> dict[str, Any]:
    accepted = client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A).json()
    return client.get(accepted["status_url"], headers=AUTH_A).json()["result"]


def test_suggestions_reuse_current_evidence(client: TestClient, resume_id: str, job_id: str, llm: ScriptedLLM) -> None:
    _evidence(client, resume_id, job_id)

    result = _suggest(client, resume_id, job_id)

    assert [s["bullet_id"] for s in result["suggestions"]] == ["p7"]
    assert llm.calls["_MappingOutput"] == 1  # not mapped a second time


def test_removed_requirements_drive_no_suggestions(
    client: TestClient, resume_id: str, job_id: str, llm: ScriptedLLM
) -> None:
    _evidence(client, resume_id, job_id)
    client.patch(f"/jobs/{job_id}/requirements", json={"remove": ["required_skills.1"]}, headers=AUTH_A)

    result = _suggest(client, resume_id, job_id)

    assert llm.calls["_MappingOutput"] == 2  # list changed, so mapped again
    mapping_prompt = [p for p in llm.client.prompts if "<resume_lines>" in p][-1]
    assert "[required_skills.1]" not in mapping_prompt and "[required_skills.0]" in mapping_prompt
    assert result["suggestions"] == []  # p7 was only linked through the removed requirement
    assert "required_skills.1" not in {r["id"] for r in result["not_supported"]}


# --- GET /resumes/{id}/jobs/{id}/suggestions -----------------------------------------------


def test_get_suggestions_before_generating_is_404(client: TestClient, resume_id: str, job_id: str) -> None:
    response = client.get(f"/resumes/{resume_id}/jobs/{job_id}/suggestions", headers=AUTH_A)

    assert response.status_code == 404 and _code(response) == "no_suggestions"


def test_get_suggestions_returns_the_last_generated_result(client: TestClient, resume_id: str, job_id: str) -> None:
    _evidence(client, resume_id, job_id)
    generated = _suggest(client, resume_id, job_id)

    response = client.get(f"/resumes/{resume_id}/jobs/{job_id}/suggestions", headers=AUTH_A)

    assert response.status_code == 200 and response.json() == generated


# --- Authorization -------------------------------------------------------------------------


def test_other_users_cannot_reach_tailoring_endpoints(client: TestClient, resume_id: str, job_id: str) -> None:
    _evidence(client, resume_id, job_id)
    base = f"/resumes/{resume_id}/jobs/{job_id}"
    attempts = [
        client.get(f"/jobs/{job_id}", headers=AUTH_B),
        client.patch(f"/jobs/{job_id}/requirements", json={"add": ["Go"]}, headers=AUTH_B),
        client.get(f"{base}/evidence", headers=AUTH_B),
        client.post(f"{base}/evidence", headers=AUTH_B),
        client.put(f"{base}/statements", json={"statements": {}}, headers=AUTH_B),
        client.get(f"{base}/suggestions", headers=AUTH_B),
    ]

    for response in attempts:
        assert response.status_code == 404, response.request.url


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/jobs/x"),
        ("patch", "/jobs/x/requirements"),
        ("get", "/resumes/x/jobs/y/evidence"),
        ("post", "/resumes/x/jobs/y/evidence"),
        ("put", "/resumes/x/jobs/y/statements"),
        ("get", "/resumes/x/jobs/y/suggestions"),
    ],
)
def test_tailoring_endpoints_require_a_token(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, path).status_code == 401
