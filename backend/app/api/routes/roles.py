"""Job titles the resume supports, independent of any specific job description."""

from typing import Any

from fastapi import APIRouter, BackgroundTasks, status

from app.api.auth import CurrentUser
from app.api.deps import AppServices, Services
from app.api.errors import ApiError
from app.api.routes.resumes import effective_tree
from app.api.tasks import new_task, run_task
from app.schemas.api import TaskAccepted
from app.schemas.roles import TitleRecommendations
from app.services.roles import recommend_titles
from app.storage.repository import ResumeRecord

router = APIRouter(prefix="/resumes/{resume_id}/roles", tags=["roles"])


@router.post("", status_code=status.HTTP_202_ACCEPTED)
def start_recommend_titles(
    resume_id: str, user: CurrentUser, services: Services, background: BackgroundTasks
) -> TaskAccepted:
    resume = services.repo.resume(user.id, resume_id)
    task = new_task(services, user.id, "job_titles", resume_id=resume.id)
    background.add_task(run_task, services, task, lambda: _recommend(services, user.id, resume))
    return TaskAccepted(task_id=task.id, status=task.status, status_url=f"/tasks/{task.id}")


@router.get("")
def get_recommended_titles(resume_id: str, user: CurrentUser, services: Services) -> TitleRecommendations:
    services.repo.resume(user.id, resume_id)  # ownership check
    result = services.repo.title_recommendations(user.id, resume_id)
    if result is None:
        raise ApiError(404, "no_recommendations", "Generate role suggestions for this resume first.")
    return result


def _recommend(services: AppServices, owner_id: str, resume: ResumeRecord) -> dict[str, Any]:
    result = recommend_titles(resume.id, effective_tree(resume), transport=services.transport)
    services.repo.save_title_recommendations(owner_id, resume.id, result)
    return result.model_dump()
