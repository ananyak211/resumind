"""Run long operations after the response and record their outcome on a TaskRecord."""

import logging
from collections.abc import Callable
from typing import Any

from app.api.deps import AppServices
from app.llm.client import LLMError, LLMTimeoutError
from app.services.jd_analysis import JDNotRecognizedError
from app.storage.repository import TaskRecord, TaskStatus

logger = logging.getLogger(__name__)


def new_task(
    services: AppServices, owner_id: str, kind: str, resume_id: str | None = None, job_id: str | None = None
) -> TaskRecord:
    return services.repo.add_task(TaskRecord(owner_id=owner_id, kind=kind, resume_id=resume_id, job_id=job_id))


def run_task(services: AppServices, task: TaskRecord, work: Callable[[], dict[str, Any]]) -> None:
    repo = services.repo
    repo.update_task(task.id, status=TaskStatus.RUNNING)
    try:
        result = work()
    except LLMTimeoutError:
        _fail(services, task, "llm_timeout", "The AI service took too long. Try again.")
    except JDNotRecognizedError:
        _fail(
            services,
            task,
            "jd_not_recognized",
            "This doesn't look like a job description. Paste the full posting, including requirements and responsibilities.",
        )
    except LLMError:
        _fail(services, task, "llm_error", "The AI service could not complete the request. Try again.")
    except Exception as exc:
        # Type only: messages and tracebacks can carry resume text.
        logger.error("task.failed kind=%s task=%s error=%s", task.kind, task.id, type(exc).__name__)
        _fail(services, task, "internal_error", "Something went wrong. Try again.")
    else:
        repo.update_task(task.id, status=TaskStatus.SUCCEEDED, result=result)


def _fail(services: AppServices, task: TaskRecord, code: str, message: str) -> None:
    services.repo.update_task(task.id, status=TaskStatus.FAILED, error={"code": code, "message": message})
