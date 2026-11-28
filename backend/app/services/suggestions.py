"""Turn a master resume and a JD into fact-checked rewrite suggestions."""

from concurrent.futures import ThreadPoolExecutor

from app.config import get_settings
from app.llm.client import LLMTransport
from app.schemas.resume import Block, ResumeTree
from app.schemas.tailoring import (
    BulletSuggestion,
    EvidenceLink,
    EvidenceMap,
    JDAnalysis,
    Requirement,
    Suggestion,
    SuggestionsResult,
)
from app.services.evidence import map_requirements, requirements_from
from app.services.jd_analysis import analyze_jd
from app.services.parsing import parse_docx
from app.services.rewriter import suggest_bullet
from app.storage.base import JDStore, ResumeStore

NEIGHBOURS = 2  # lines either side used as context outside an experience role


def generate_suggestions(
    master_resume_id: str,
    jd_id: str,
    *,
    resumes: ResumeStore,
    jds: JDStore,
    transport: LLMTransport | None = None,
    max_concurrency: int | None = None,
    requirements: list[Requirement] | None = None,
    evidence: EvidenceMap | None = None,
) -> SuggestionsResult:
    """Only the JD analysis is stored; suggestions are returned for the user to review.

    `requirements` replaces the JD's own list (after the user removed or added some);
    `evidence` skips mapping when a mapping for exactly that list is already known.
    """
    master = resumes.get_master(master_resume_id)
    tree = master.tree or parse_docx(master.path)
    if evidence is None:
        if requirements is None:
            requirements = requirements_from(_jd_analysis(jd_id, jds, transport))
        evidence = map_requirements(tree, requirements, transport=transport)

    targets = evidence.rewrite_targets()
    blocks = {block.id: block for block in tree.iter_blocks()}
    workers = max(1, max_concurrency or get_settings().llm_max_concurrency)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [
            pool.submit(suggest_bullet, blocks[bullet_id], nearby_context(tree, bullet_id), links, transport=transport)
            for bullet_id, links in targets.items()
        ]
        results = [future.result() for future in futures]

    passed = [r for r in results if r.changed and r.fact_check is not None and r.fact_check.passed]
    suggestions = [_to_suggestion(result, targets[result.bullet_id]) for result in passed]
    return SuggestionsResult(
        master_resume_id=master_resume_id,
        jd_id=jd_id,
        suggestions=suggestions,
        not_supported=_not_supported(evidence),
        discarded=sum(1 for result in results if result.discarded),
        already_fits=sum(1 for result in results if not result.changed and not result.discarded),
    )


def nearby_context(tree: ResumeTree, block_id: str) -> list[Block]:
    """The role heading and sibling bullets, or the section heading and neighbouring lines."""
    for section in tree.sections:
        for role in section.roles:
            lines = [*role.header, *role.bullets]
            if any(block.id == block_id for block in lines):
                return [block for block in lines if block.id != block_id]
        ids = [block.id for block in section.blocks]
        if block_id in ids:
            index = ids.index(block_id)
            before = section.blocks[max(0, index - NEIGHBOURS) : index]
            after = section.blocks[index + 1 : index + 1 + NEIGHBOURS]
            return ([section.heading] if section.heading else []) + before + after
    raise KeyError(block_id)


def _jd_analysis(jd_id: str, jds: JDStore, transport: LLMTransport | None) -> JDAnalysis:
    stored = jds.get(jd_id)
    if stored.analysis is not None:
        return stored.analysis
    analysis = analyze_jd(stored.text, transport=transport)
    jds.save_analysis(jd_id, analysis)
    return analysis


def _to_suggestion(result: BulletSuggestion, links: list[EvidenceLink]) -> Suggestion:
    return Suggestion(
        bullet_id=result.bullet_id,
        original=result.original_text,
        suggested=result.text,
        reason=result.reason,
        supporting_requirement=links[0].requirement_text,
    )


def _not_supported(evidence: EvidenceMap) -> list[Requirement]:
    return [Requirement(id=l.requirement_id, text=l.requirement_text) for l in evidence.links if not l.supported]
