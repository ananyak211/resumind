"""Extract what a job description explicitly asks for."""

import re

from pydantic import BaseModel

from app.llm.client import LLMTransport, complete_json
from app.schemas.tailoring import JDAnalysis

PROMPT_NAME = "jd_analysis"
MIN_JD_CHARACTERS = 100

LIST_FIELDS = ("required_skills", "preferred_skills", "responsibilities", "tools")
SINGLE_FIELDS = ("role_title", "seniority")


class JDTooShortError(ValueError):
    pass


class JDNotRecognizedError(ValueError):
    """Long enough to pass the length check, but nothing in it reads as a job requirement."""


class JDExtraction(BaseModel):
    """What the model is asked to return (JDAnalysis minus bookkeeping)."""

    role_title: str | None
    required_skills: list[str]
    preferred_skills: list[str]
    responsibilities: list[str]
    tools: list[str]
    seniority: str | None


def analyze_jd(text: str, *, transport: LLMTransport | None = None) -> JDAnalysis:
    """Return the JD's stated requirements; anything not found verbatim in the JD is dropped."""
    stripped = text.strip()
    if len(stripped) < MIN_JD_CHARACTERS:
        raise JDTooShortError(
            f"The job description is too short ({len(stripped)} characters). "
            f"Paste the full posting: at least {MIN_JD_CHARACTERS} characters."
        )
    raw = complete_json(PROMPT_NAME, {"job_description": stripped}, JDExtraction, transport=transport)
    analysis = ground_in_jd(raw, stripped)
    if analysis.role_title is None and not any(getattr(analysis, field) for field in LIST_FIELDS):
        raise JDNotRecognizedError("no grounded role title or requirements found in the text")
    return analysis


def ground_in_jd(extraction: JDExtraction, jd_text: str) -> JDAnalysis:
    """Keep only values that appear in the JD (ignoring case and whitespace), de-duplicated."""
    haystack = _normalise(jd_text)
    dropped = 0
    updates: dict[str, object] = {}

    for field in LIST_FIELDS:
        kept: list[str] = []
        seen: set[str] = set()
        for item in getattr(extraction, field):
            key = _normalise(item)
            if not key or key not in haystack:
                dropped += 1
            elif key not in seen:
                seen.add(key)
                kept.append(item.strip())
        updates[field] = kept

    for field in SINGLE_FIELDS:
        value = getattr(extraction, field)
        if value is not None and _normalise(value) not in haystack:
            dropped += 1
            value = None
        updates[field] = value.strip() if value else None

    return JDAnalysis(**updates, dropped_ungrounded=dropped)  # type: ignore[arg-type]


def _normalise(text: str) -> str:
    return " ".join(re.sub(r"[‘’]", "'", text).casefold().split())
