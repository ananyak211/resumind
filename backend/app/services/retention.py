"""Delete resumes and jobs nobody kept.

A "kept" resume or job is one with at least one version made from it — the user explicitly
exported something and it's sitting in their Library. Anything else is draft work: an upload
that was never tailored, or a job description pasted and abandoned. After RETENTION_DAYS
(config, default 30) those are deleted the same way "delete my data" deletes anything else —
the record, its file, and every cache derived from it.

There's no scheduler in this app yet (storage itself is still in-memory, not Supabase), so this
runs as a best-effort sweep on server startup (see app/main.py) and is otherwise a plain,
directly-testable function. A real deployment would call `purge_expired` from a scheduled job
instead of relying on restarts.
"""

import logging
from datetime import UTC, datetime, timedelta

from app.storage.blobs import LocalBlobStore
from app.storage.repository import DeletionCounts, InMemoryRepository

logger = logging.getLogger(__name__)


def purge_expired(
    repo: InMemoryRepository, blobs: LocalBlobStore, *, retention_days: int, now: datetime | None = None
) -> DeletionCounts:
    now = now or datetime.now(UTC)
    cutoff = now - timedelta(days=retention_days)

    total = DeletionCounts()
    for resume in repo.resumes_without_versions_older_than(cutoff):
        total = total + repo.delete_resume_cascade(resume.owner_id, resume.id)
    for job in repo.jobs_without_versions_older_than(cutoff):
        total = total + repo.delete_job_cascade(job.owner_id, job.id)

    for key in total.blob_keys:
        blobs.delete(key)

    if total.resumes or total.jobs:
        logger.info(
            "retention.purged resumes=%d jobs=%d versions=%d tasks=%d files=%d",
            total.resumes,
            total.jobs,
            total.versions,
            total.tasks,
            len(total.blob_keys),
        )
    return total
