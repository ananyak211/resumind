"""PostHog analytics (app/analytics.py).

Every event name and property shape is fixed centrally, not left to each call site, so a
bad call is structurally rejected rather than merely caught by convention. The end-to-end
test below runs the real API with a secret standing in for resume/JD text sprinkled through
the filename, company name and JD text, and proves it never reaches a captured event -
the same style docs/privacy-audit.md and tests/test_privacy.py already use for logs.
"""

from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.analytics import EVENTS, AnalyticsError, _validate, capture
from tests import docx_builders
from tests.conftest import AUTH_A
from tests.scripted_llm import JD_TEXT

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ACCEPTED = {"p7": "Led the migration of the billing service to Python 3.11."}
SECRET = "ZEBRA-ANALYTICS-SECRET-9d41 has a space, so it can never pass as an id"


class FakeAnalyticsTransport:
    def __init__(self) -> None:
        self.events: list[tuple[str, str, dict[str, object]]] = []

    def capture(self, distinct_id: str, event: str, properties: dict[str, object]) -> None:
        self.events.append((distinct_id, event, dict(properties)))


@pytest.fixture
def analytics():
    fake = FakeAnalyticsTransport()
    with patch("app.analytics.get_default_transport", return_value=fake):
        yield fake


# --- schema guardrails: a bad event or property can't be expressed, let alone sent -------------


def test_unknown_event_is_rejected() -> None:
    with pytest.raises(AnalyticsError):
        _validate("not_a_real_event", {})


def test_unknown_property_is_rejected() -> None:
    with pytest.raises(AnalyticsError):
        _validate("resume_uploaded", {"resume_id": "abc123def456", "filename": "secret_resume.docx"})


def test_free_text_in_an_id_shaped_property_is_rejected() -> None:
    with pytest.raises(AnalyticsError):
        _validate("resume_uploaded", {"resume_id": SECRET, "file_type": "docx"})


def test_an_enum_property_rejects_anything_outside_its_fixed_values() -> None:
    with pytest.raises(AnalyticsError):
        _validate("resume_exported", {"version_id": "abc123", "file_type": "a scanned image of a resume"})


def test_a_negative_count_is_rejected() -> None:
    with pytest.raises(AnalyticsError):
        _validate("version_saved", {"version_id": "abc123", "accepted_count": -1})


def test_a_non_bool_duplicate_flag_is_rejected() -> None:
    with pytest.raises(AnalyticsError):
        _validate("jd_submitted", {"job_id": "abc123", "char_count": 500, "duplicate": "yes"})


def test_a_valid_event_passes_through_unchanged() -> None:
    clean = _validate("resume_uploaded", {"resume_id": "abc123", "file_type": "docx", "duration_ms": 120})
    assert clean == {"resume_id": "abc123", "file_type": "docx", "duration_ms": 120}


def test_none_valued_properties_are_dropped_not_sent_as_null() -> None:
    clean = _validate("jd_submitted", {"job_id": "abc123", "resume_id": None, "char_count": 200, "duplicate": False})
    assert "resume_id" not in clean


def test_every_known_event_declares_at_least_one_allowed_property() -> None:
    assert all(EVENTS[name] for name in EVENTS)


# --- capture() never raises and never forwards a bad call to the transport ---------------------


def test_capture_drops_an_invalid_call_without_raising_or_sending_it(analytics: FakeAnalyticsTransport) -> None:
    capture("user-a", "resume_uploaded", {"resume_id": SECRET, "file_type": "docx"})
    assert analytics.events == []


def test_capture_drops_an_unknown_event_without_raising(analytics: FakeAnalyticsTransport) -> None:
    capture("user-a", "resume_deleted_oops_typo", {})
    assert analytics.events == []


def test_capture_sends_a_valid_call_to_the_transport(analytics: FakeAnalyticsTransport) -> None:
    capture("user-a", "resume_uploaded", {"resume_id": "abc123", "file_type": "docx", "duration_ms": 50})
    assert analytics.events == [("user-a", "resume_uploaded", {"resume_id": "abc123", "file_type": "docx", "duration_ms": 50})]


# --- end-to-end: the real pipeline never puts resume or JD text in an event --------------------


def _upload(client: TestClient, tmp_path: Path) -> str:
    data = docx_builders.build_styled_resume(tmp_path / "resume.docx").read_bytes()
    filename = f"{SECRET}.docx"
    return client.post("/resumes", files={"file": (filename, data, DOCX)}, headers=AUTH_A).json()["id"]


def test_a_full_pipeline_run_never_leaks_resume_or_jd_text_into_an_analytics_event(
    client: TestClient, tmp_path: Path, analytics: FakeAnalyticsTransport
) -> None:
    resume_id = _upload(client, tmp_path)

    jd_with_secret = JD_TEXT + f"\n\n{SECRET}\n"
    job = client.post(
        "/jobs", json={"resume_id": resume_id, "text": jd_with_secret, "company": f"Acme {SECRET} Corp"}, headers=AUTH_A
    ).json()
    client.get(job["status_url"], headers=AUTH_A)
    job_id = job["job_id"]

    client.patch(
        f"/resumes/{resume_id}/profile",
        json={"sections": {"sec-p2": {"type": "summary"}}, "moves": {}},
        headers=AUTH_A,
    )

    client.post("/suggestions", json={"resume_id": resume_id, "job_id": job_id}, headers=AUTH_A)

    version = client.post(
        "/versions", json={"resume_id": resume_id, "job_id": job_id, "changes": ACCEPTED}, headers=AUTH_A
    ).json()
    client.get(f"/versions/{version['id']}/download", headers=AUTH_A)
    client.put(f"/versions/{version['id']}/application-status", json={"status": "submitted"}, headers=AUTH_A)

    fired = {event for _, event, _ in analytics.events}
    assert fired >= {
        "resume_uploaded",
        "parse_corrected",
        "jd_submitted",
        "suggestions_generated",
        "version_saved",
        "resume_exported",
        "status_changed",
        "application_created",
    }

    for distinct_id, event, properties in analytics.events:
        assert SECRET not in distinct_id
        assert SECRET not in event
        for key, value in properties.items():
            assert SECRET not in str(value), f"{event}.{key} leaked the secret: {value!r}"
            # Every value must also conform to the schema actually used in production: this
            # loop re-validates what was *sent*, not just what was *passed in*.
            _validate(event, {key: value})
