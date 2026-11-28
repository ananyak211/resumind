"""Reword a single resume bullet toward the JD requirements it is evidence for."""

import math
import re

from app.llm.client import LLMError, LLMTransport, complete_json
from app.schemas.resume import Block
from app.schemas.tailoring import BulletSuggestion, EvidenceLink, FactCheckResult, RewriteResult
from app.services.evidence import EVIDENCE_KINDS
from app.services.fact_check import fact_check
from app.services.writing import TYPED_BULLET

PROMPT_NAME = "rewrite_bullet"
MAX_LENGTH_RATIO = 1.2
NUMBER = re.compile(r"\d+(?:[.,]\d+)*")


class NotLinkedError(ValueError):
    """The bullet was not linked to a supported requirement by evidence mapping."""


class RewriteRejectedError(Exception):
    """The suggestion broke a rewrite rule; the caller keeps the original bullet."""


def rewrite_bullet(
    bullet: Block,
    nearby_context: list[Block],
    jd_requirements: list[EvidenceLink],
    *,
    transport: LLMTransport | None = None,
) -> RewriteResult:
    _check_linked(bullet, jd_requirements)
    original = _without_typed_bullet(bullet.text)
    max_characters = math.floor(len(original) * MAX_LENGTH_RATIO)
    variables = {
        "bullet": original,
        "context": "\n".join(block.text for block in nearby_context),
        "requirements": "\n".join(f"- {link.requirement_text}" for link in jd_requirements),
        "max_characters": str(max_characters),
        "original_characters": str(len(original)),
    }
    result = complete_json(PROMPT_NAME, variables, RewriteResult, transport=transport)

    new_text = result.new_text.strip()
    problem = _rule_violation(new_text, original, max_characters)
    if problem is not None:
        raise RewriteRejectedError(f"{bullet.id}: {problem}")
    return RewriteResult(new_text=_without_typed_bullet(new_text), reason=" ".join(result.reason.split()))


def suggest_bullet(
    bullet: Block,
    nearby_context: list[Block],
    jd_requirements: list[EvidenceLink],
    *,
    transport: LLMTransport | None = None,
) -> BulletSuggestion:
    """Rewrite and fact-check one bullet. Any failure keeps the original text."""
    try:
        result = rewrite_bullet(bullet, nearby_context, jd_requirements, transport=transport)
    except (RewriteRejectedError, LLMError) as exc:
        return _keep_original(bullet, f"No suggestion: {exc}", discarded=True)

    original = _without_typed_bullet(bullet.text)
    if result.new_text == original:
        return _keep_original(bullet, "The bullet already fits; no change suggested.")
    check = fact_check(original, result.new_text, [b.text for b in nearby_context], transport=transport)
    if not check.passed:
        return _keep_original(bullet, f"Suggestion discarded by fact check: {check.reason}", check, discarded=True)
    return BulletSuggestion(
        bullet_id=bullet.id,
        original_text=bullet.text,
        text=result.new_text,
        changed=True,
        reason=result.reason,
        fact_check=check,
    )


def _keep_original(
    bullet: Block, reason: str, check: FactCheckResult | None = None, *, discarded: bool = False
) -> BulletSuggestion:
    return BulletSuggestion(
        bullet_id=bullet.id,
        original_text=bullet.text,
        text=bullet.text,
        changed=False,
        reason=reason,
        fact_check=check,
        discarded=discarded,
    )


def _check_linked(bullet: Block, links: list[EvidenceLink]) -> None:
    if bullet.kind not in EVIDENCE_KINDS:
        raise NotLinkedError(f"{bullet.id}: only bullets and text lines can be rewritten")
    if not links:
        raise NotLinkedError(f"{bullet.id}: no requirements given")
    for link in links:
        if not link.supported:
            raise NotLinkedError(f"{bullet.id}: requirement {link.requirement_id} is not_supported")
        if bullet.id not in link.bullet_ids:
            raise NotLinkedError(f"{bullet.id}: not linked to requirement {link.requirement_id}")


def _rule_violation(new_text: str, original: str, max_characters: int) -> str | None:
    if not new_text:
        return "suggestion is empty"
    if "\n" in new_text or "\r" in new_text:
        return "suggestion spans more than one line"
    if len(_without_typed_bullet(new_text)) > max_characters:
        return f"suggestion is longer than {max_characters} characters"
    # Only the bullet's own numbers: a year from the role heading would add a date.
    known_numbers = set(NUMBER.findall(original))
    if any(n not in known_numbers for n in NUMBER.findall(new_text)):
        return "suggestion contains a number that is not in the original bullet"
    return None


def _without_typed_bullet(text: str) -> str:
    return TYPED_BULLET.sub("", text, count=1).strip()
