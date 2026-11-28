"""Resume and JD text must never reach a log, an error response, or (eventually) analytics.

See docs/privacy-audit.md for the audit this file backs up and why each check exists.
"""

import logging
import re
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from tests import docx_builders
from tests.conftest import AUTH_A

SECRET = "ZEBRA-PRIVACY-AUDIT-SECRET-6f2a"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
APP_DIR = Path(__file__).resolve().parents[1] / "app"


@pytest.fixture
def resume_id(client: TestClient, tmp_path: Path) -> str:
    data = docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()
    return client.post("/resumes", files={"file": ("resume.docx", data, DOCX)}, headers=AUTH_A).json()["id"]

# --- Finding 2: validation errors must never echo the submitted value ------------------------


def test_validation_error_never_echoes_the_submitted_value(client: TestClient) -> None:
    # `company` must be a string; sending the wrong type is the one documented way the default
    # FastAPI handler would echo back exactly what was submitted.
    response = client.post(
        "/jobs", json={"text": "x" * 150, "company": {"leaked": SECRET}}, headers=AUTH_A
    )

    assert response.status_code == 422
    assert SECRET not in response.text
    body = response.json()
    assert body["error"]["code"] == "invalid_request"
    assert "company" in body["error"]["message"]
    assert "leaked" not in response.text  # the dict's own key must not leak either


def test_validation_error_names_every_bad_field(client: TestClient) -> None:
    response = client.post("/jobs", json={"text": 12345, "company": 67890}, headers=AUTH_A)

    assert response.status_code == 422
    message = response.json()["error"]["message"]
    assert "company" in message and "text" in message


# --- Finding 3: an unhandled exception must never log or return its own message ----------------


def test_an_unhandled_exception_never_logs_its_message(
    client: TestClient, resume_id: str, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    with patch(
        "app.api.routes.resumes.effective_tree",
        side_effect=ValueError(f"corrupt content near: {SECRET}"),
    ):
        response = client.get(f"/resumes/{resume_id}", headers=AUTH_A)

    assert response.status_code == 500
    assert SECRET not in response.text
    assert response.json()["error"]["code"] == "internal_error"
    assert SECRET not in caplog.text
    # It must still be logged as *something useful* — just not the message itself.
    assert "ValueError" in caplog.text
    assert f"/resumes/{resume_id}" in caplog.text


def test_an_unhandled_exception_does_not_crash_the_server_process(client: TestClient, resume_id: str) -> None:
    """The exception must be fully absorbed, not just hidden from the response body."""
    with patch("app.api.routes.resumes.effective_tree", side_effect=RuntimeError(SECRET)):
        response = client.get(f"/resumes/{resume_id}", headers=AUTH_A)
        assert response.status_code == 500
    # The client still works afterward — nothing took the app down.
    assert client.get("/health").status_code == 200


# --- Static guard: no new logging of resume/JD content without this test noticing -------------


KNOWN_SAFE_LOGGER_FILES = {
    APP_DIR / "llm" / "client.py",
    APP_DIR / "api" / "tasks.py",
    APP_DIR / "api" / "errors.py",
    APP_DIR / "main.py",
    APP_DIR / "services" / "retention.py",  # logs counts only: resumes/jobs/versions/tasks/files
    APP_DIR / "analytics.py",  # logs event names and exception type names only, never properties
}


def _python_files(root: Path) -> list[Path]:
    return [p for p in root.rglob("*.py") if "__pycache__" not in p.parts]


def test_no_logging_or_print_calls_outside_the_known_safe_files() -> None:
    """Pins today's clean state: a new logger.*/print( call anywhere else must be reviewed
    against docs/privacy-audit.md before this test is updated to allow it."""
    offenders = []
    for path in _python_files(APP_DIR):
        if path in KNOWN_SAFE_LOGGER_FILES:
            continue
        text = path.read_text(encoding="utf-8")
        if re.search(r"\bprint\(", text) or re.search(r"\blogger\.\w+\(|\blogging\.(debug|info|warning|error|critical)\(", text):
            offenders.append(str(path.relative_to(APP_DIR.parent)))
    assert offenders == []


def test_known_safe_logger_calls_still_log_only_ids_and_type_names() -> None:
    """Regression-pins the exact safe arguments of each known logger call, so a future edit
    that adds a raw text argument fails loudly here rather than leaking silently."""
    tasks_src = (APP_DIR / "api" / "tasks.py").read_text(encoding="utf-8")
    assert 'logger.error("task.failed kind=%s task=%s error=%s", task.kind, task.id, type(exc).__name__)' in tasks_src

    client_src = (APP_DIR / "llm" / "client.py").read_text(encoding="utf-8")
    assert 'logger.warning("llm.invalid_output prompt=%s attempt=%d problem=%s", prompt_name, attempt, problem)' in client_src

    errors_src = (APP_DIR / "api" / "errors.py").read_text(encoding="utf-8")
    middleware_src = errors_src[errors_src.index("class _SanitizeUnhandledErrorsMiddleware") : errors_src.index("def install_error_handlers")]
    assert "type(exc).__name__" in middleware_src
    assert "str(exc)" not in middleware_src  # the one thing the catch-all handler must never log


def test_no_apierror_or_domain_error_embeds_resume_or_jd_text() -> None:
    """Every raise site may embed ids, counts, and fixed labels, but never an attribute that
    holds actual resume/JD content (.text, .original, .suggested, and the like)."""
    risky_attrs = (".text", ".original", ".suggested", ".requirement_text", ".gaps", ".supporting")
    offenders = []
    for path in _python_files(APP_DIR):
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if "raise" not in line and "Error(" not in line:
                continue
            if any(attr in line for attr in risky_attrs):
                offenders.append(f"{path.relative_to(APP_DIR.parent)}:{lineno}: {line.strip()}")
    assert offenders == []
