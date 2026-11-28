import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api.deps import AppServices
from app.llm.fake import FakeLLMClient
from tests import docx_builders
from tests.conftest import AUTH_A, AUTH_B

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

TITLE = {
    "title": "Senior Backend Engineer",
    "band": "Strong",
    "stretch": False,
    "supporting_ids": ["p7", "p14"],
    "gaps": ["Kubernetes"],
}


def _upload(client: TestClient, tmp_path: Path, headers: dict[str, str] = AUTH_A) -> str:
    data = docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()
    return client.post("/resumes", files={"file": ("jordan.docx", data, DOCX)}, headers=headers).json()["id"]


def _code(response: Any) -> str:
    return response.json()["error"]["code"]


@pytest.fixture
def resume_id(client: TestClient, tmp_path: Path) -> str:
    return _upload(client, tmp_path)


def _generate(client: TestClient, services: AppServices, resume_id: str, *titles: dict[str, object]) -> dict[str, Any]:
    services.transport = FakeLLMClient([json.dumps({"titles": list(titles)})])
    accepted = client.post(f"/resumes/{resume_id}/roles", headers=AUTH_A).json()
    return client.get(accepted["status_url"], headers=AUTH_A).json()


def test_generates_and_stores_recommendations(client: TestClient, services: AppServices, resume_id: str) -> None:
    task = _generate(client, services, resume_id, TITLE)

    assert task["status"] == "succeeded" and task["kind"] == "job_titles"
    result = task["result"]
    assert result["resume_id"] == resume_id
    assert len(result["titles"]) == 1
    rec = result["titles"][0]
    assert rec["title"] == "Senior Backend Engineer"
    assert rec["band"] == "Strong"
    assert [s["bullet_id"] for s in rec["supporting"]] == ["p7", "p14"]
    assert rec["gaps"] == ["Kubernetes"]


def test_get_before_generating_is_404(client: TestClient, resume_id: str) -> None:
    response = client.get(f"/resumes/{resume_id}/roles", headers=AUTH_A)

    assert response.status_code == 404 and _code(response) == "no_recommendations"


def test_get_returns_the_last_generated_result(client: TestClient, services: AppServices, resume_id: str) -> None:
    _generate(client, services, resume_id, TITLE)

    response = client.get(f"/resumes/{resume_id}/roles", headers=AUTH_A)

    assert response.status_code == 200
    assert response.json()["titles"][0]["title"] == "Senior Backend Engineer"


def test_a_title_without_two_real_supporting_lines_never_reaches_the_api(
    client: TestClient, services: AppServices, resume_id: str
) -> None:
    weak = {**TITLE, "title": "Chief Astronaut", "supporting_ids": ["p7"]}
    task = _generate(client, services, resume_id, TITLE, weak)

    titles = [t["title"] for t in task["result"]["titles"]]
    assert titles == ["Senior Backend Engineer"]


def test_a_title_with_a_percentage_never_reaches_the_api(client: TestClient, services: AppServices, resume_id: str) -> None:
    bad = {**TITLE, "title": "Backend Engineer (90% match)"}
    task = _generate(client, services, resume_id, bad)

    assert task["result"]["titles"] == []


def test_failed_generation_reports_a_code_without_details(client: TestClient, services: AppServices, resume_id: str) -> None:
    from app.llm.client import LLMTimeoutError

    services.transport = FakeLLMClient([LLMTimeoutError("LLM request timed out")])
    accepted = client.post(f"/resumes/{resume_id}/roles", headers=AUTH_A).json()

    task = client.get(accepted["status_url"], headers=AUTH_A).json()

    assert task["status"] == "failed" and task["error"]["code"] == "llm_timeout"


# --- Authorization -------------------------------------------------------------------------


def test_other_users_cannot_reach_your_role_recommendations(
    client: TestClient, services: AppServices, resume_id: str
) -> None:
    _generate(client, services, resume_id, TITLE)

    assert client.get(f"/resumes/{resume_id}/roles", headers=AUTH_B).status_code == 404
    assert client.post(f"/resumes/{resume_id}/roles", headers=AUTH_B).status_code == 404


@pytest.mark.parametrize(("method", "path"), [("get", "/resumes/x/roles"), ("post", "/resumes/x/roles")])
def test_roles_endpoints_require_a_token(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, path).status_code == 401
