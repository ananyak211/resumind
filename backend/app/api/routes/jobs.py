from typing import Any

from fastapi import APIRouter, BackgroundTasks, status

from app.analytics import capture
from app.api.auth import CurrentUser
from app.api.deps import AppServices, Services
from app.api.errors import ApiError
from app.api.tasks import new_task, run_task
from app.api.views import job_response
from app.schemas.api import (
    MAX_COMPANY_CHARACTERS,
    MAX_JD_CHARACTERS,
    MAX_REQUIREMENT_CHARACTERS,
    MAX_REQUIREMENTS,
    JobAccepted,
    JobCreate,
    JobResponse,
    JobUrlFetch,
    JobUrlFetched,
    RequirementsEdit,
)
from app.schemas.tailoring import Requirement
from app.services.jd_analysis import MIN_JD_CHARACTERS, analyze_jd
from app.services.job_fetch import JobFetchError, fetch_job_posting
from app.storage.repository import JobRecord

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.post("/fetch-url")
def fetch_url(body: JobUrlFetch, user: CurrentUser) -> JobUrlFetched:
    """Pulls the text off a pasted job-posting link so the user doesn't have to copy it in
    by hand. Returned text still goes through the same length/content checks as pasted text
    when the job is actually created - this endpoint only pre-fills the form."""
    url = body.url.strip()
    if not url:
        raise ApiError(422, "empty_url", "Paste a job posting link.")
    try:
        text, suggested_company = fetch_job_posting(url)
    except JobFetchError as exc:
        raise ApiError(422, exc.code, exc.message) from None
    return JobUrlFetched(text=text[:MAX_JD_CHARACTERS], suggested_company=suggested_company)


@router.post("", status_code=status.HTTP_202_ACCEPTED)
def create_job(body: JobCreate, user: CurrentUser, services: Services, background: BackgroundTasks) -> JobAccepted:
    text = body.text.strip()
    if len(text) < MIN_JD_CHARACTERS:
        raise ApiError(
            422,
            "jd_too_short",
            f"The job description is too short ({len(text)} characters). "
            f"Paste the full posting: at least {MIN_JD_CHARACTERS} characters.",
        )
    if len(text) > MAX_JD_CHARACTERS:
        raise ApiError(
            422,
            "jd_too_long",
            f"The job description is too long ({len(text)} characters). Keep it under {MAX_JD_CHARACTERS:,}.",
        )
    company = " ".join(body.company.split())
    if not company:
        raise ApiError(422, "company_required", "Enter the company you're applying to.")
    if len(company) > MAX_COMPANY_CHARACTERS:
        raise ApiError(422, "company_too_long", f"Keep the company name under {MAX_COMPANY_CHARACTERS} characters.")
    duplicate = False
    if body.resume_id is not None:
        services.repo.resume(user.id, body.resume_id)  # 404s if missing or owned by someone else
        duplicate = services.repo.duplicate_job_for_resume(user.id, body.resume_id, text) is not None
    job = services.repo.add_job(JobRecord(owner_id=user.id, resume_id=body.resume_id, text=text, company=company))
    task = new_task(services, user.id, "jd_analysis", resume_id=body.resume_id, job_id=job.id)
    background.add_task(run_task, services, task, lambda: _analyze(services, job))
    capture(
        user.id,
        "jd_submitted",
        {"job_id": job.id, "resume_id": body.resume_id, "char_count": len(text), "duplicate": duplicate},
    )
    return JobAccepted(job_id=job.id, task_id=task.id, status=task.status, status_url=f"/tasks/{task.id}", duplicate=duplicate)


@router.get("/{job_id}")
def get_job(job_id: str, user: CurrentUser, services: Services) -> JobResponse:
    return job_response(services.repo.job(user.id, job_id))


@router.patch("/{job_id}/requirements")
def edit_requirements(job_id: str, body: RequirementsEdit, user: CurrentUser, services: Services) -> JobResponse:
    job = ready_job(services, user.id, job_id)
    current = job.requirements or []

    unknown = sorted(set(body.remove) - {r.id for r in current})
    if unknown:
        raise ApiError(422, "unknown_requirement", f"Unknown requirement ids: {', '.join(unknown)}")
    kept = [r for r in current if r.id not in set(body.remove)]

    seen = {r.text.casefold() for r in kept}
    next_index = job.next_user_requirement
    for raw in body.add:
        text = " ".join(raw.split())
        if not text:
            raise ApiError(422, "empty_requirement", "A requirement cannot be empty.")
        if len(text) > MAX_REQUIREMENT_CHARACTERS:
            raise ApiError(
                422, "requirement_too_long", f"Keep each requirement under {MAX_REQUIREMENT_CHARACTERS} characters."
            )
        if text.casefold() in seen:
            raise ApiError(422, "duplicate_requirement", "That requirement is already in the list.")
        seen.add(text.casefold())
        kept.append(Requirement(id=f"user.{next_index}", text=text))
        next_index += 1
    if len(kept) > MAX_REQUIREMENTS:
        raise ApiError(422, "too_many_requirements", f"Keep the list to {MAX_REQUIREMENTS} requirements or fewer.")

    updated = services.repo.update_job(job.model_copy(update={"requirements": kept, "next_user_requirement": next_index}))
    return job_response(updated)


def ready_job(services: AppServices, owner_id: str, job_id: str) -> JobRecord:
    job = services.repo.job(owner_id, job_id)
    if job.requirements is None:
        raise ApiError(409, "job_not_ready", "The job description is still being analysed. Try again shortly.")
    return job


def _analyze(services: AppServices, job: JobRecord) -> dict[str, Any]:
    analysis = analyze_jd(job.text, transport=services.transport)
    services.repo.save_analysis(job.id, analysis)
    return {"job_id": job.id, "requirements": analysis.model_dump()}
