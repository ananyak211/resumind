from fastapi import APIRouter

from app.api.auth import CurrentUser
from app.api.deps import Services
from app.schemas.api import TaskResponse

router = APIRouter(prefix="/tasks", tags=["tasks"])


@router.get("/{task_id}")
def get_task(task_id: str, user: CurrentUser, services: Services) -> TaskResponse:
    task = services.repo.task(user.id, task_id)
    return TaskResponse(id=task.id, kind=task.kind, status=task.status, result=task.result, error=task.error)
