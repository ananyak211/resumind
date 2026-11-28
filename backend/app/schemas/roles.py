"""Job titles the candidate's resume supports, independent of any specific job description."""

from enum import StrEnum

from pydantic import BaseModel


class FitBand(StrEnum):
    STRONG = "Strong"
    GOOD = "Good"
    EXPLORE = "Explore"


class SupportingItem(BaseModel):
    bullet_id: str
    text: str


class TitleRecommendation(BaseModel):
    title: str
    band: FitBand
    stretch: bool  # an adjacent role: a believable next step, not a close match to today's work
    supporting: list[SupportingItem]  # always >= 2; resume lines that genuinely support this title
    gaps: list[str]  # skills/experience the resume doesn't show that this title typically needs


class TitleRecommendations(BaseModel):
    resume_id: str
    titles: list[TitleRecommendation]
