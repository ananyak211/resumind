"""One test per Release 1 edge case: scanned/image-only file, password-protected or corrupt
file, resume with no clear headings, vague/non-JD text, a resume that already fits the JD,
a model timeout, and a duplicate JD for the same resume."""

import io
import json
import re
from pathlib import Path
from unittest.mock import patch

from docx import Document
from fastapi.testclient import TestClient

from app.llm.client import LLMTimeoutError
from app.llm.fake import FakeLLMClient
from app.schemas.resume import ResumeTree
from app.schemas.tailoring import EvidenceLabel, EvidenceLink, EvidenceMap, Requirement
from app.services.jd_analysis import JDNotRecognizedError, analyze_jd
from app.services.parsing import parse_docx
from app.services.suggestions import generate_suggestions
from app.storage.base import MasterResume
from app.storage.repository import InMemoryRepository, SingleResumeStore
from tests import docx_builders, pdf_builders
from tests.conftest import AUTH_A
from tests.scripted_llm import JD_TEXT

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF = "application/pdf"
ACCEPTED = {"p7": "Led the migration of the billing service to Python 3.11."}


def _upload(client: TestClient, tmp_path: Path) -> str:
    data = docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()
    return client.post("/resumes", files={"file": ("resume.docx", data, DOCX)}, headers=AUTH_A).json()["id"]


def _job(client: TestClient, resume_id: str | None = None) -> str:
    body = {"text": JD_TEXT, "company": "Acme Corp"}
    if resume_id is not None:
        body["resume_id"] = resume_id
    accepted = client.post("/jobs", json=body, headers=AUTH_A).json()
    client.get(accepted["status_url"], headers=AUTH_A)  # let the analysis task finish
    return accepted["job_id"]


def _version(client: TestClient, resume_id: str, job_id: str) -> dict:
    client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A)
    body = {"resume_id": resume_id, "job_id": job_id, "changes": ACCEPTED}
    return client.post("/versions", json=body, headers=AUTH_A).json()


# --- 1. Scanned or image-only file: a clear message, no guessing at content that isn't there ---


def test_a_blank_scanned_style_docx_is_rejected_with_a_clear_message(client: TestClient) -> None:
    document = Document()
    document.add_paragraph("")
    document.add_paragraph("   ")
    buffer = io.BytesIO()
    document.save(buffer)

    response = client.post("/resumes", files={"file": ("scan.docx", buffer.getvalue(), DOCX)}, headers=AUTH_A)

    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "empty_resume"
    assert "scanned image" in body["error"]["message"].lower()


# --- 2. Password-protected or corrupt file: a clear message, not a stack trace -----------------


def test_a_password_protected_file_is_rejected_with_a_clear_message(client: TestClient, tmp_path: Path) -> None:
    data = pdf_builders.build_encrypted_pdf(tmp_path / "secret.pdf").read_bytes()

    response = client.post("/resumes", files={"file": ("secret.pdf", data, PDF)}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "password_protected"


# --- 3. Resume with no clear headings: flagged for review, not guessed at ----------------------


def test_a_resume_with_no_clear_headings_is_flagged_for_review(client: TestClient, tmp_path: Path) -> None:
    data = docx_builders.build_unstructured_resume(tmp_path / "resume.docx").read_bytes()

    response = client.post("/resumes", files={"file": ("resume.docx", data, DOCX)}, headers=AUTH_A)

    assert response.status_code == 201
    tree = response.json()["tree"]
    assert tree["needs_review"] is True
    assert any(s["needs_review"] for s in tree["sections"])


# --- 4. Vague or non-JD text: long enough, but nothing reads as a job requirement --------------


def test_vague_non_jd_text_is_rejected_even_though_it_passes_the_length_check() -> None:
    vague = ("Our team values collaboration, honesty, and curiosity above all else. " * 3).strip()
    assert len(vague) >= 100  # passes the length gate; it's the content that's the problem

    empty_extraction = json.dumps(
        {
            "role_title": None,
            "required_skills": [],
            "preferred_skills": [],
            "responsibilities": [],
            "tools": [],
            "seniority": None,
        }
    )
    fake = FakeLLMClient([empty_extraction])

    try:
        analyze_jd(vague, transport=fake)
        raised = False
    except JDNotRecognizedError:
        raised = True
    assert raised


# --- 5. A resume that already fits the JD: say so, don't manufacture changes --------------------


def test_a_resume_that_already_fits_the_jd_says_so_instead_of_forcing_changes(tmp_path: Path) -> None:
    resume_path = docx_builders.build_styled_resume(tmp_path / "resume.docx")
    tree: ResumeTree = parse_docx(resume_path)
    master = MasterResume(id="r1", path=resume_path, tree=tree)
    requirements = [Requirement(id="required_skills.0", text="Python")]
    evidence = EvidenceMap(
        links=[
            EvidenceLink(
                requirement_id="required_skills.0",
                requirement_text="Python",
                label=EvidenceLabel.MATCHED,
                bullet_ids=["p7"],
                reason="Already mentions Python.",
            )
        ]
    )

    def respond(prompt: str, schema: type) -> str:
        assert schema.__name__ == "RewriteResult"
        bullet = re.search(r"<bullet>\n(.*)\n</bullet>", prompt).group(1)  # type: ignore[union-attr]
        return json.dumps({"new_text": bullet, "reason": "Already strong as written."})

    transport = FakeLLMClient(responder=respond)

    result = generate_suggestions(
        "r1",
        "jd1",
        resumes=SingleResumeStore(master),
        jds=InMemoryRepository(),
        transport=transport,
        requirements=requirements,
        evidence=evidence,
    )

    assert result.suggestions == []
    assert result.already_fits == 1
    assert result.fits_well is True


# --- 6. Model timeout: keep the user's existing work, let them retry ----------------------------


def test_a_model_timeout_keeps_existing_work_and_a_retry_can_still_succeed(
    client: TestClient, tmp_path: Path, services
) -> None:
    resume_id = _upload(client, tmp_path)
    job_id = _job(client)
    version = _version(client, resume_id, job_id)
    assert version["id"]  # a real, already-accepted version exists before the timeout

    with patch.object(services.transport, "complete", side_effect=LLMTimeoutError("timed out")):
        accepted = client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A).json()
        failed_task = client.get(accepted["status_url"], headers=AUTH_A).json()

    assert failed_task["status"] == "failed"
    assert failed_task["error"]["code"] == "llm_timeout"

    # The version accepted before the timeout was never touched.
    unaffected = client.get(f"/versions/{version['id']}", headers=AUTH_A).json()
    assert unaffected == version

    # The user can retry the same request once the LLM responds normally again.
    retry = client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A).json()
    retry_task = client.get(retry["status_url"], headers=AUTH_A).json()
    assert retry_task["status"] == "succeeded"


# --- 7. Duplicate JD for the same resume: tell the user, don't silently merge or block ----------


def test_a_duplicate_jd_for_the_same_resume_is_flagged(client: TestClient, tmp_path: Path) -> None:
    resume_id = _upload(client, tmp_path)

    first = client.post("/jobs", json={"resume_id": resume_id, "text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A)
    second = client.post("/jobs", json={"resume_id": resume_id, "text": JD_TEXT, "company": "Acme Corp"}, headers=AUTH_A)

    assert first.json()["duplicate"] is False
    assert second.json()["duplicate"] is True
    assert second.json()["job_id"] != first.json()["job_id"]  # still its own independent job
