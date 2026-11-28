"""Build API views that combine stored records."""

from app.schemas.api import (
    EvidenceItem,
    EvidenceView,
    JobResponse,
    LibraryVersion,
    RequirementCategory,
    RequirementView,
    SupportingLine,
    UserStatement,
)
from app.schemas.resume import ResumeTree
from app.schemas.tailoring import EvidenceMap, Requirement
from app.storage.repository import JobRecord, VersionRecord

CATEGORIES: dict[str, RequirementCategory] = {
    "required_skills": "required",
    "preferred_skills": "preferred",
    "responsibilities": "responsibility",
    "tools": "tool",
    "user": "added",
}


def requirement_view(requirement: Requirement) -> RequirementView:
    prefix = requirement.id.split(".", 1)[0]
    return RequirementView(
        id=requirement.id,
        text=requirement.text,
        category=CATEGORIES.get(prefix, "added"),
        source="user" if prefix == "user" else "jd",
    )


def evidence_view(
    resume_id: str,
    job_id: str,
    tree: ResumeTree,
    requirements: list[Requirement],
    evidence: EvidenceMap | None,
    statements: dict[str, str],
) -> EvidenceView:
    """One item per current requirement. Links for removed requirements are dropped;
    requirements added (or whose text changed) since the mapping are "unchecked"."""
    texts = {block.id: block.text for block in tree.iter_blocks()}
    links = {link.requirement_id: link for link in (evidence.links if evidence else [])}
    items = []
    for requirement in requirements:
        link = links.get(requirement.id)
        if link is None or link.requirement_text != requirement.text:
            status, reason, supporting = "unchecked", None, []
        else:
            status, reason = link.label.value, link.reason
            supporting = [SupportingLine(bullet_id=i, text=texts[i]) for i in link.bullet_ids if i in texts]
        text = statements.get(requirement.id)
        items.append(
            EvidenceItem(
                requirement=requirement_view(requirement),
                status=status,
                reason=reason,
                supporting=supporting,
                statement=UserStatement(text=text) if text and status == "not_supported" else None,
            )
        )
    return EvidenceView(resume_id=resume_id, job_id=job_id, mapped=evidence is not None, items=items)


def job_response(job: JobRecord) -> JobResponse:
    requirements = None if job.requirements is None else [requirement_view(r) for r in job.requirements]
    role_title = job.analysis.role_title if job.analysis else None
    return JobResponse(
        id=job.id, company=job.company, ready=job.requirements is not None, role_title=role_title, requirements=requirements
    )


def library_version(version: VersionRecord, resume_filename: str, job: JobRecord) -> LibraryVersion:
    return LibraryVersion(
        id=version.id,
        resume_id=version.resume_id,
        resume_filename=resume_filename,
        job_id=version.job_id,
        company=job.company,
        role_title=job.analysis.role_title if job.analysis else None,
        accepted_changes=len(version.change_set),
        application_status=version.application_status,
        locked=version.locked,
        download_url=f"/versions/{version.id}/download",
        created_at=version.created_at,
    )


def evidence_covers(evidence: EvidenceMap | None, requirements: list[Requirement]) -> bool:
    """True when the mapping was made for exactly this requirement list."""
    if evidence is None:
        return False
    return [(l.requirement_id, l.requirement_text) for l in evidence.links] == [(r.id, r.text) for r in requirements]
