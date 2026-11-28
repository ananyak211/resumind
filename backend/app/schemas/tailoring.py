from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, computed_field

REQUIREMENT_FIELDS = ("required_skills", "preferred_skills", "responsibilities", "tools")


class JDAnalysis(BaseModel):
    """What a job description explicitly states. Every string is quoted from the JD."""

    role_title: str | None
    required_skills: list[str]
    preferred_skills: list[str]
    responsibilities: list[str]
    tools: list[str]
    seniority: str | None
    # Items the model returned that could not be found in the JD text, so were removed.
    dropped_ungrounded: int = 0

    def requirements(self) -> list["Requirement"]:
        """Each listed item as a requirement with a stable id such as "required_skills.0"."""
        return [
            Requirement(id=f"{field}.{index}", text=text)
            for field in REQUIREMENT_FIELDS
            for index, text in enumerate(getattr(self, field))
        ]


class EvidenceLabel(StrEnum):
    MATCHED = "matched"
    REPHRASABLE = "rephrasable"
    NOT_SUPPORTED = "not_supported"


class Requirement(BaseModel):
    id: str  # "<field>.<index>", e.g. "required_skills.0"
    text: str


class EvidenceLink(BaseModel):
    requirement_id: str
    requirement_text: str
    label: EvidenceLabel
    bullet_ids: list[str]  # always empty for not_supported
    reason: str

    @property
    def supported(self) -> bool:
        return self.label is not EvidenceLabel.NOT_SUPPORTED


class EvidenceMap(BaseModel):
    links: list[EvidenceLink]

    def rewrite_targets(self) -> dict[str, list[EvidenceLink]]:
        """Bullet id -> the supported requirements it is evidence for. not_supported never appears."""
        targets: dict[str, list[EvidenceLink]] = {}
        for link in self.links:
            if link.supported:
                for bullet_id in link.bullet_ids:
                    targets.setdefault(bullet_id, []).append(link)
        return targets


class RewriteResult(BaseModel):
    new_text: str
    reason: str


class FactCheckResult(BaseModel):
    passed: bool
    layer: Literal["deterministic", "llm"] | None  # which layer failed; None when passed
    offending_phrase: str | None
    reason: str


class BulletSuggestion(BaseModel):
    """What the user reviews for one bullet. text is the original whenever a check failed."""

    bullet_id: str
    original_text: str
    text: str
    changed: bool
    reason: str
    fact_check: FactCheckResult | None = None
    # True when a suggestion was produced but thrown away (rule broken, fact check failed, LLM error).
    discarded: bool = False


class Suggestion(BaseModel):
    """A rewrite that passed both fact-check layers, ready for the user to approve or reject."""

    bullet_id: str
    original: str
    suggested: str
    reason: str
    supporting_requirement: str  # first JD requirement (in JD order) this bullet is evidence for


class SuggestionsResult(BaseModel):
    master_resume_id: str
    jd_id: str
    suggestions: list[Suggestion]
    not_supported: list[Requirement]
    # Bullets that were rewritten but kept as original (rule broken, fact check failed, LLM error).
    discarded: int
    # Bullets the model looked at and left alone because they already read well: evidence found
    # them, but the rewrite would have been the same text, so there was nothing to suggest.
    already_fits: int = 0

    @computed_field  # lets the frontend say "looks like a strong fit" instead of showing an empty list
    @property
    def fits_well(self) -> bool:
        return not self.suggestions and self.already_fits > 0
