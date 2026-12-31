"""GET/POST /resumes/{resume_id}/jobs/{job_id}/chat: the experience-gap chat assistant."""

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api.auth import User, get_token_verifier
from app.api.deps import AppServices
from app.llm.fake import FakeLLMClient
from app.main import create_app
from app.storage.blobs import LocalBlobStore
from app.storage.repository import InMemoryRepository
from tests import docx_builders
from tests.scripted_llm import JD_RESPONSE, JD_TEXT, MAPPING

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
AUTH_A = {"Authorization": "Bearer token-a"}
AUTH_B = {"Authorization": "Bearer token-b"}
TOKENS = {"token-a": User(id="user-a"), "token-b": User(id="user-b")}


class FakeVerifier:
    def verify(self, token: str) -> User | None:
        return TOKENS.get(token)


def _chat_response(reply: str, drafts: list[dict[str, str]] | None = None) -> str:
    return json.dumps({"reply": reply, "drafts": drafts or []})


@pytest.fixture
def responses() -> dict[str, Any]:
    """Mutable: a test overwrites responses["chat"] to control what the assistant says next."""
    return {"chat": _chat_response("Tell me more about that.")}


@pytest.fixture
def services(tmp_path: Path, responses: dict[str, Any]) -> AppServices:
    def respond(prompt: str, schema: type) -> str:
        name = schema.__name__
        if name == "JDExtraction":
            return JD_RESPONSE
        if name == "_MappingOutput":
            return json.dumps(MAPPING)
        if name == "_ChatOutput":
            return responses["chat"]
        raise AssertionError(f"unscripted schema: {name}")

    fake = FakeLLMClient(responder=respond)
    return AppServices(repo=InMemoryRepository(), blobs=LocalBlobStore(tmp_path / "blobs"), transport=fake)


@pytest.fixture
def client(services: AppServices) -> TestClient:
    app = create_app(services)
    app.dependency_overrides[get_token_verifier] = FakeVerifier
    return TestClient(app)


@pytest.fixture
def resume_id(client: TestClient, tmp_path: Path) -> str:
    data = docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()
    return client.post("/resumes", files={"file": ("resume.docx", data, DOCX)}, headers=AUTH_A).json()["id"]


@pytest.fixture
def job_id(client: TestClient) -> str:
    accepted = client.post("/jobs", json={"text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A).json()
    client.get(accepted["status_url"], headers=AUTH_A)
    return accepted["job_id"]


@pytest.fixture
def evidence_ready(client: TestClient, resume_id: str, job_id: str) -> None:
    # MAPPING (tests/scripted_llm.py) explicitly covers a few requirements; every other
    # requirement is grounded to not_supported by default, including preferred_skills.0.
    accepted = client.post(f"/resumes/{resume_id}/jobs/{job_id}/evidence", headers=AUTH_A).json()
    client.get(accepted["status_url"], headers=AUTH_A)


def _path(resume_id: str, job_id: str) -> str:
    return f"/resumes/{resume_id}/jobs/{job_id}/chat"


def test_a_fresh_chat_is_empty(client: TestClient, resume_id: str, job_id: str) -> None:
    response = client.get(_path(resume_id, job_id), headers=AUTH_A)

    assert response.status_code == 200
    assert response.json() == {"messages": [], "drafts": {}}


def test_sending_a_message_appends_both_sides_of_the_turn(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None, responses: dict[str, Any]
) -> None:
    responses["chat"] = _chat_response("Have you done anything like that, even informally?")

    response = client.post(
        _path(resume_id, job_id), json={"message": "I'm not sure I have Kubernetes experience"}, headers=AUTH_A
    )

    assert response.status_code == 200
    messages = response.json()["messages"]
    assert messages[-2] == {"role": "user", "text": "I'm not sure I have Kubernetes experience"}
    assert messages[-1] == {"role": "assistant", "text": "Have you done anything like that, even informally?"}


def test_a_grounded_draft_is_returned_and_persisted(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None, responses: dict[str, Any]
) -> None:
    responses["chat"] = _chat_response(
        "Got it, here's a draft.",
        [{"requirement_id": "preferred_skills.0", "text": "I containerized and deployed a service with Kubernetes."}],
    )

    response = client.post(_path(resume_id, job_id), json={"message": "I did deploy with Kubernetes once"}, headers=AUTH_A)

    assert response.status_code == 200
    drafts = response.json()["drafts"]
    # The leading first-person subject is stripped mechanically, regardless of whether the
    # model followed the prompt's resume-bullet-style instruction - see test_chat_api.py's
    # test_a_draft_that_still_reads_first_person_after_stripping_is_dropped for the other half.
    assert drafts["preferred_skills.0"]["text"] == "Containerized and deployed a service with Kubernetes."
    assert drafts["preferred_skills.0"]["requirement_id"] == "preferred_skills.0"
    assert drafts["preferred_skills.0"]["requirement_text"]  # filled in from the real requirement, not the model

    fetched = client.get(_path(resume_id, job_id), headers=AUTH_A).json()
    assert fetched == response.json()


def test_a_draft_that_still_reads_first_person_after_stripping_is_dropped(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None, responses: dict[str, Any]
) -> None:
    responses["chat"] = _chat_response(
        "Got it, here's a draft.",
        [{"requirement_id": "preferred_skills.0", "text": "Worked with my team to deploy a service with Kubernetes."}],
    )

    response = client.post(_path(resume_id, job_id), json={"message": "I did deploy with Kubernetes once"}, headers=AUTH_A)

    assert response.json()["drafts"] == {}


def test_a_draft_with_no_first_person_wording_passes_through_unchanged(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None, responses: dict[str, Any]
) -> None:
    responses["chat"] = _chat_response(
        "Got it, here's a draft.",
        [{"requirement_id": "preferred_skills.0", "text": "Containerized and deployed a service with Kubernetes."}],
    )

    response = client.post(_path(resume_id, job_id), json={"message": "I did deploy with Kubernetes once"}, headers=AUTH_A)

    assert response.json()["drafts"]["preferred_skills.0"]["text"] == "Containerized and deployed a service with Kubernetes."


def test_a_draft_for_an_id_that_isnt_a_real_requirement_is_dropped(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None, responses: dict[str, Any]
) -> None:
    responses["chat"] = _chat_response("...", [{"requirement_id": "made_up.0", "text": "x"}])

    response = client.post(_path(resume_id, job_id), json={"message": "hi"}, headers=AUTH_A)

    assert response.json()["drafts"] == {}


def test_history_accumulates_across_turns(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None
) -> None:
    client.post(_path(resume_id, job_id), json={"message": "first"}, headers=AUTH_A)

    response = client.post(_path(resume_id, job_id), json={"message": "second"}, headers=AUTH_A)

    texts = [m["text"] for m in response.json()["messages"]]
    assert texts.count("first") == 1 and texts.count("second") == 1
    assert len(response.json()["messages"]) == 4


def test_an_empty_message_is_rejected(client: TestClient, resume_id: str, job_id: str, evidence_ready: None) -> None:
    response = client.post(_path(resume_id, job_id), json={"message": "   "}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty_message"


def test_a_message_over_the_limit_is_rejected(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None
) -> None:
    response = client.post(_path(resume_id, job_id), json={"message": "x" * 2001}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "message_too_long"


def test_another_users_chat_404s(client: TestClient, resume_id: str, job_id: str) -> None:
    assert client.get(_path(resume_id, job_id), headers=AUTH_B).status_code == 404
    assert client.post(_path(resume_id, job_id), json={"message": "hi"}, headers=AUTH_B).status_code == 404


def test_chat_is_refused_once_every_gap_has_evidence_or_a_statement(
    client: TestClient, resume_id: str, job_id: str, evidence_ready: None
) -> None:
    view = client.get(f"/resumes/{resume_id}/jobs/{job_id}/evidence", headers=AUTH_A).json()
    not_supported_ids = [item["requirement"]["id"] for item in view["items"] if item["status"] == "not_supported"]
    assert not_supported_ids, "fixture should leave at least one requirement unsupported"
    client.put(
        f"/resumes/{resume_id}/jobs/{job_id}/statements",
        json={"statements": {rid: "I have done this before." for rid in not_supported_ids}},
        headers=AUTH_A,
    )

    response = client.post(_path(resume_id, job_id), json={"message": "hi"}, headers=AUTH_A)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "nothing_unsupported"
