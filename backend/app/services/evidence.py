"""Link each JD requirement to the resume bullets that support it, if any."""

from typing import Literal

from pydantic import BaseModel

from app.llm.client import LLMTransport, complete_json
from app.schemas.resume import Block, BlockKind, ResumeTree
from app.schemas.tailoring import EvidenceLabel, EvidenceLink, EvidenceMap, JDAnalysis, Requirement

PROMPT_NAME = "evidence_mapping"
EVIDENCE_KINDS = (BlockKind.BULLET, BlockKind.TEXT)
NO_EVIDENCE_REASON = "No resume bullet was identified that supports this requirement."


class _LinkOutput(BaseModel):
    requirement_id: str
    label: Literal["matched", "rephrasable", "not_supported"]
    bullet_ids: list[str]
    reason: str


class _MappingOutput(BaseModel):
    links: list[_LinkOutput]


def requirements_from(jd: JDAnalysis) -> list[Requirement]:
    return jd.requirements()


def evidence_blocks(tree: ResumeTree) -> list[Block]:
    """Lines that can serve as evidence. Headings (section and role) are excluded."""
    return [block for block in tree.iter_blocks() if block.kind in EVIDENCE_KINDS]


def map_evidence(
    resume_tree: ResumeTree, jd_analysis: JDAnalysis, *, transport: LLMTransport | None = None
) -> EvidenceMap:
    return map_requirements(resume_tree, requirements_from(jd_analysis), transport=transport)


def map_requirements(
    resume_tree: ResumeTree, requirements: list[Requirement], *, transport: LLMTransport | None = None
) -> EvidenceMap:
    """Label each requirement (from the JD or added by the user) against the resume's lines."""
    if not requirements:
        return EvidenceMap(links=[])
    blocks = evidence_blocks(resume_tree)
    variables = {
        "requirements": "\n".join(f"[{r.id}] {r.text}" for r in requirements),
        "bullets": "\n".join(f"[{b.id}] {b.text}" for b in blocks),
    }
    output = complete_json(PROMPT_NAME, variables, _MappingOutput, transport=transport)
    return _enforce(output, requirements, {b.id for b in blocks})


def _enforce(output: _MappingOutput, requirements: list[Requirement], bullet_ids: set[str]) -> EvidenceMap:
    """One link per requirement, in JD order. A supported label needs at least one real bullet."""
    by_requirement: dict[str, _LinkOutput] = {}
    for link in output.links:
        by_requirement.setdefault(link.requirement_id, link)  # first answer wins; unknown ids ignored

    links = []
    for requirement in requirements:
        raw = by_requirement.get(requirement.id)
        label = EvidenceLabel(raw.label) if raw else EvidenceLabel.NOT_SUPPORTED
        supporting = [i for i in dict.fromkeys(raw.bullet_ids) if i in bullet_ids] if raw else []
        reason = _one_line(raw.reason) if raw else ""

        if label is not EvidenceLabel.NOT_SUPPORTED and not supporting:
            label, reason = EvidenceLabel.NOT_SUPPORTED, NO_EVIDENCE_REASON
        if label is EvidenceLabel.NOT_SUPPORTED:
            supporting, reason = [], reason or NO_EVIDENCE_REASON

        links.append(
            EvidenceLink(
                requirement_id=requirement.id,
                requirement_text=requirement.text,
                label=label,
                bullet_ids=supporting,
                reason=reason,
            )
        )
    return EvidenceMap(links=links)


def _one_line(text: str) -> str:
    return " ".join(text.split())
