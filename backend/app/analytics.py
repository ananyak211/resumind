"""The only path from the backend to PostHog.

Rule 6 (CLAUDE.md): resume text must never appear in logs, analytics events or error
reports. For logs and errors that's enforced by discipline at each call site (see
docs/privacy-audit.md); here it's enforced structurally instead. Every event name this
module will send, and every property name allowed on it, is fixed in EVENTS below. Every
property value is validated against a shape-based rule keyed off its name (an "_id" suffix
must be a short id-shaped token, a "_count"/"_ms" suffix must be a non-negative number, an
enum-listed name must be one of its fixed values) before anything is sent. A call that
doesn't fit is dropped and logged by type only, the same way an unhandled request exception
is - it never reaches PostHog, and it never takes down the request that triggered it.
"""

import logging
import re
from functools import lru_cache
from typing import Protocol

from app.config import get_settings

logger = logging.getLogger(__name__)

# event name -> the only properties it may carry. Keep every event here even if a caller
# only ever uses a subset: an unlisted property, not just an unlisted event, is rejected.
EVENTS: dict[str, frozenset[str]] = {
    "resume_uploaded": frozenset({"resume_id", "file_type", "duration_ms"}),
    "parse_corrected": frozenset({"resume_id", "correction_count"}),
    "jd_submitted": frozenset({"job_id", "resume_id", "char_count", "duplicate"}),
    "suggestions_generated": frozenset(
        {"resume_id", "job_id", "suggestion_count", "discarded_count", "already_fits_count", "duration_ms"}
    ),
    "suggestion_accepted": frozenset({"resume_id", "job_id", "bullet_id"}),
    "suggestion_rejected": frozenset({"resume_id", "job_id", "bullet_id"}),
    "resume_exported": frozenset({"version_id", "resume_id", "job_id", "file_type"}),
    "version_saved": frozenset({"version_id", "resume_id", "job_id", "accepted_count"}),
    # No Application Tracker exists yet (blocked on docs/PRD.md section 8's status list).
    # These fire off the interim proxy field VersionRecord.application_status instead: see
    # VersionRecord.locked's docstring. Re-point them at the real tracker once it lands.
    "application_created": frozenset({"version_id"}),
    "status_changed": frozenset({"version_id", "status"}),
}

# Names, not values, decide how a value is checked - so the rule travels with the property
# wherever it's used, and a new property can't be added to EVENTS without also deciding
# which bucket it falls into.
ENUM_PROPERTIES: dict[str, frozenset[str]] = {
    "file_type": frozenset({"docx", "pdf"}),
    "status": frozenset({"none", "submitted"}),
}
BOOL_PROPERTIES = frozenset({"duplicate"})
ID_PATTERN = re.compile(r"^[a-z0-9_-]{1,64}$")  # our ids: uuid4 hex, or short ones like "p7"


class AnalyticsError(ValueError):
    """An event or property this module doesn't recognise, or a value of the wrong shape."""


class AnalyticsTransport(Protocol):
    def capture(self, distinct_id: str, event: str, properties: dict[str, object]) -> None: ...


class _NullTransport:
    """No PostHog key configured (e.g. local dev, tests): drop silently, nothing to send to."""

    def capture(self, distinct_id: str, event: str, properties: dict[str, object]) -> None:
        pass


class PosthogTransport:
    def __init__(self, client: "object") -> None:
        self._client = client

    def capture(self, distinct_id: str, event: str, properties: dict[str, object]) -> None:
        self._client.capture(event, distinct_id=distinct_id, properties=properties)  # type: ignore[attr-defined]


@lru_cache
def get_default_transport() -> AnalyticsTransport:
    settings = get_settings()
    if settings.posthog_api_key is None:
        return _NullTransport()
    from posthog import Posthog

    key = settings.posthog_api_key.get_secret_value()
    return PosthogTransport(Posthog(key, host=settings.posthog_host))


def capture(user_id: str, event: str, properties: dict[str, object] | None = None, *, transport: AnalyticsTransport | None = None) -> None:
    """Send one event. Never raises: a bad call or a PostHog outage is logged by type only
    and dropped, the same way app/api/tasks.py treats a failure it can't let take down the
    request that triggered it."""
    try:
        clean = _validate(event, properties or {})
    except AnalyticsError as exc:
        logger.warning("analytics.invalid_event event=%s error=%s", event, type(exc).__name__)
        return
    try:
        (transport or get_default_transport()).capture(user_id, event, clean)
    except Exception as exc:
        logger.warning("analytics.capture_failed event=%s error=%s", event, type(exc).__name__)


def _validate(event: str, properties: dict[str, object]) -> dict[str, object]:
    allowed = EVENTS.get(event)
    if allowed is None:
        raise AnalyticsError(f"unknown analytics event: {event!r}")
    clean = {key: value for key, value in properties.items() if value is not None}
    unknown = set(clean) - allowed
    if unknown:
        raise AnalyticsError(f"{event}: properties not allowed on this event: {sorted(unknown)}")
    for key, value in clean.items():
        _validate_property(event, key, value)
    return clean


def _validate_property(event: str, key: str, value: object) -> None:
    if key in ENUM_PROPERTIES:
        if value not in ENUM_PROPERTIES[key]:
            raise AnalyticsError(f"{event}.{key}: {value!r} is not one of {sorted(ENUM_PROPERTIES[key])}")
        return
    if key in BOOL_PROPERTIES:
        if not isinstance(value, bool):
            raise AnalyticsError(f"{event}.{key} must be a bool")
        return
    if key.endswith("_id"):
        if not isinstance(value, str) or not ID_PATTERN.match(value):
            raise AnalyticsError(f"{event}.{key} must be a short id-shaped string")
        return
    if key.endswith(("_count", "_ms")):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
            raise AnalyticsError(f"{event}.{key} must be a non-negative number")
        return
    # No rule for this property name: refuse rather than guess, so a new property can only
    # be added by deciding, right here, which shape it's allowed to have.
    raise AnalyticsError(f"{event}.{key}: no validation rule defined for this property name")
