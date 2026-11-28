import time
from typing import Any

from fastapi import APIRouter, BackgroundTasks, status

from app.analytics import capture
from app.api.auth import CurrentUser
from app.api.deps import AppServices, Services
from app.api.routes.resumes import effective_tree
from app.api.tasks import new_task, run_task
from app.api.views import evidence_covers
from app.schemas.api import SuggestionsRequest, TaskAccepted
from app.services.suggestions import generate_suggestions
from app.storage.base import MasterResume
from app.storage.repository import JobRecord, ResumeRecord, SingleResumeStore

router = APIRouter(prefix="/suggestions", tags=["suggestions"])


@router.post("", status_code=status.HTTP_202_ACCEPTED)
def create_suggestions(
    body: SuggestionsRequest, user: CurrentUser, services: Services, background: BackgroundTasks
) -> TaskAccepted:
    resume = services.repo.resume(user.id, body.resume_id)
    job = services.repo.job(user.id, body.job_id)
    task = new_task(services, user.id, "suggestions", resume_id=resume.id, job_id=job.id)
    background.add_task(run_task, services, task, lambda: _generate(services, user.id, resume, job))
    return TaskAccepted(task_id=task.id, status=task.status, status_url=f"/tasks/{task.id}")


def _generate(services: AppServices, owner_id: str, resume: ResumeRecord, job: JobRecord) -> dict[str, Any]:
    """Uses the user's edited requirement list. Their own statements are never passed in."""
    master = MasterResume(id=resume.id, path=services.blobs.path(resume.blob_key), tree=effective_tree(resume))
    job = services.repo.job(owner_id, job.id)  # pick up edits made since the request
    stored = services.repo.evidence(owner_id, resume.id, job.id)
    reusable = stored if job.requirements is not None and evidence_covers(stored, job.requirements) else None
    start = time.perf_counter()
    result = generate_suggestions(
        resume.id,
        job.id,
        resumes=SingleResumeStore(master),
        jds=services.repo,
        transport=services.transport,
        requirements=job.requirements,
        evidence=reusable,
    )
    services.repo.save_suggestions(owner_id, result)
    capture(
        owner_id,
        "suggestions_generated",
        {
            "resume_id": resume.id,
            "job_id": job.id,
            "suggestion_count": len(result.suggestions),
            "discarded_count": result.discarded,
            "already_fits_count": result.already_fits,
            "duration_ms": round((time.perf_counter() - start) * 1000),
        },
    )
    return result.model_dump()
