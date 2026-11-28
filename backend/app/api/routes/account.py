"""'Delete my data': remove everything this user has stored, files included."""

from fastapi import APIRouter

from app.api.auth import CurrentUser
from app.api.deps import Services
from app.schemas.api import DeletionSummary

router = APIRouter(prefix="/me", tags=["account"])


@router.delete("")
def delete_my_data(user: CurrentUser, services: Services) -> DeletionSummary:
    counts = services.repo.delete_all_for_owner(user.id)
    for key in counts.blob_keys:
        services.blobs.delete(key)
    return DeletionSummary(
        resumes_deleted=counts.resumes,
        jobs_deleted=counts.jobs,
        versions_deleted=counts.versions,
        tasks_deleted=counts.tasks,
        files_deleted=len(counts.blob_keys),
    )
