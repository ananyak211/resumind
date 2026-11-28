"""Suggest job titles the resume supports, independent of any specific job description."""

import re
from typing import Literal

from pydantic import BaseModel

from app.llm.client import LLMTransport, complete_json
from app.schemas.resume import ResumeTree
from app.schemas.roles import FitBand, SupportingItem, TitleRecommendation, TitleRecommendations
from app.services.evidence import evidence_blocks

PROMPT_NAME = "job_titles"
MIN_SUPPORTING_ITEMS = 2
MAX_TITLES = 8  # the prompt may offer up to 10; this is the cap after grounding drops weak ones

PERCENT = re.compile(r"\d+(?:\.\d+)?\s?%")


class _TitleOutput(BaseModel):
    title: str
    band: Literal["Strong", "Good", "Explore"]
    stretch: bool
    supporting_ids: list[str]
    gaps: list[str]


class _RecommendOutput(BaseModel):
    titles: list[_TitleOutput]


def recommend_titles(
    resume_id: str, candidate_profile: ResumeTree, *, transport: LLMTransport | None = None
) -> TitleRecommendations:
    """candidate_profile is the resume's (corrected) parsed tree — the same view every other
    tailoring service reads from; there is no separate candidate-profile store yet."""
    blocks = {block.id: block.text for block in evidence_blocks(candidate_profile)}
    if not blocks:
        return TitleRecommendations(resume_id=resume_id, titles=[])

    variables = {"resume_lines": "\n".join(f"[{block_id}] {text}" for block_id, text in blocks.items())}
    output = complete_json(PROMPT_NAME, variables, _RecommendOutput, transport=transport)

    titles = [t for t in (_ground(raw, blocks) for raw in output.titles) if t is not None]
    return TitleRecommendations(resume_id=resume_id, titles=titles[:MAX_TITLES])


def _ground(raw: _TitleOutput, blocks: dict[str, str]) -> TitleRecommendation | None:
    """None if the title can't stand on at least two real resume lines, or its own title text
    smuggled in a percentage despite the prompt."""
    if PERCENT.search(raw.title):
        return None
    supporting_ids = list(dict.fromkeys(i for i in raw.supporting_ids if i in blocks))  # real ids, de-duplicated
    if len(supporting_ids) < MIN_SUPPORTING_ITEMS:
        return None
    gaps = [g.strip() for g in raw.gaps if g.strip() and not PERCENT.search(g)]
    return TitleRecommendation(
        title=raw.title.strip(),
        band=FitBand(raw.band),
        stretch=raw.stretch,
        supporting=[SupportingItem(bullet_id=i, text=blocks[i]) for i in supporting_ids],
        gaps=gaps,
    )
