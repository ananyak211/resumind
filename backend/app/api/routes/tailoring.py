"""Evidence and user statements for one resume + job pair."""

from typing import Any

from fastapi import APIRouter, BackgroundTasks, status

from app.api.auth import CurrentUser
from app.api.deps import AppServices, Services
from app.api.errors import ApiError
from app.api.routes.jobs import ready_job
from app.api.routes.resumes import effective_tree
from app.api.tasks import new_task, run_task
from app.api.views import evidence_view
from app.llm.client import LLMError, LLMTimeoutError
from app.schemas.api import MAX_STATEMENT_CHARACTERS, EvidenceView, StatementsUpdate, TaskAccepted
from app.schemas.chat import MAX_CHAT_MESSAGE_CHARACTERS, ChatMessage, ChatMessageIn, ChatSession
from app.schemas.tailoring import Requirement, SuggestionsResult
from app.services.evidence import evidence_blocks, map_requirements
from app.services.experience_chat import chat_turn
from app.storage.repository import JobRecord, ResumeRecord

router = APIRouter(prefix="/resumes/{resume_id}/jobs/{job_id}", tags=["tailoring"])


@router.post("/evidence", status_code=status.HTTP_202_ACCEPTED)
def map_evidence(
    resume_id: str, job_id: str, user: CurrentUser, services: Services, background: BackgroundTasks
) -> TaskAccepted:
    resume = services.repo.resume(user.id, resume_id)
    job = ready_job(services, user.id, job_id)
    task = new_task(services, user.id, "evidence", resume_id=resume.id, job_id=job.id)
    background.add_task(run_task, services, task, lambda: _map(services, user.id, resume, job))
    return TaskAccepted(task_id=task.id, status=task.status, status_url=f"/tasks/{task.id}")


@router.get("/evidence")
def get_evidence(resume_id: str, job_id: str, user: CurrentUser, services: Services) -> EvidenceView:
    resume = services.repo.resume(user.id, resume_id)
    job = ready_job(services, user.id, job_id)
    return _view(services, user.id, resume, job)


@router.put("/statements")
def save_statements(
    resume_id: str, job_id: str, body: StatementsUpdate, user: CurrentUser, services: Services
) -> EvidenceView:
    """Store the user's own words for unsupported requirements. Nothing here is sent to the LLM."""
    resume = services.repo.resume(user.id, resume_id)
    job = ready_job(services, user.id, job_id)
    statuses = {item.requirement.id: item.status for item in _view(services, user.id, resume, job).items}

    statements = services.repo.statements(user.id, resume.id, job.id)
    for requirement_id, raw in body.statements.items():
        if requirement_id not in statuses:
            raise ApiError(422, "unknown_requirement", f"Unknown requirement id: {requirement_id}")
        if statuses[requirement_id] != "not_supported":
            raise ApiError(422, "requirement_supported", "Only requirements without evidence take your own words.")
        text = raw.strip()
        if len(text) > MAX_STATEMENT_CHARACTERS:
            raise ApiError(422, "statement_too_long", f"Keep it under {MAX_STATEMENT_CHARACTERS} characters.")
        if text:
            statements[requirement_id] = text
        else:
            statements.pop(requirement_id, None)
    services.repo.save_statements(user.id, resume.id, job.id, statements)
    return _view(services, user.id, resume, job)


@router.get("/chat")
def get_chat(resume_id: str, job_id: str, user: CurrentUser, services: Services) -> ChatSession:
    services.repo.resume(user.id, resume_id)
    ready_job(services, user.id, job_id)
    return services.repo.chat_session(user.id, resume_id, job_id)


@router.post("/chat")
def send_chat_message(
    resume_id: str, job_id: str, body: ChatMessageIn, user: CurrentUser, services: Services
) -> ChatSession:
    """A conversation to help the user articulate real experience for requirements their
    resume has no evidence for. Drafts it proposes are not saved anywhere until the user
    accepts one via PUT .../statements - this endpoint never writes a statement itself."""
    resume = services.repo.resume(user.id, resume_id)
    job = ready_job(services, user.id, job_id)
    text = body.message.strip()
    if not text:
        raise ApiError(422, "empty_message", "Type a message before sending.")
    if len(text) > MAX_CHAT_MESSAGE_CHARACTERS:
        raise ApiError(422, "message_too_long", f"Keep messages under {MAX_CHAT_MESSAGE_CHARACTERS} characters.")

    not_supported = [
        Requirement(id=item.requirement.id, text=item.requirement.text)
        for item in _view(services, user.id, resume, job).items
        if item.status == "not_supported" and item.statement is None
    ]
    if not not_supported:
        raise ApiError(409, "nothing_unsupported", "Every requirement already has evidence or your own statement.")

    session = services.repo.chat_session(user.id, resume.id, job.id)
    messages = [*session.messages, ChatMessage(role="user", text=text)]
    resume_lines = {b.id: b.text for b in evidence_blocks(effective_tree(resume))}

    try:
        reply, drafts = chat_turn(messages, not_supported, resume_lines, transport=services.transport)
    except LLMTimeoutError:
        raise ApiError(504, "llm_timeout", "The AI service took too long. Try again.") from None
    except LLMError:
        raise ApiError(502, "llm_error", "The AI service could not complete the request. Try again.") from None

    messages.append(ChatMessage(role="assistant", text=reply))
    updated_drafts = dict(session.drafts)
    for draft in drafts:
        updated_drafts[draft.requirement_id] = draft
    updated = ChatSession(messages=messages, drafts=updated_drafts)
    services.repo.save_chat_session(user.id, resume.id, job.id, updated)
    return updated


@router.get("/suggestions")
def get_suggestions(resume_id: str, job_id: str, user: CurrentUser, services: Services) -> SuggestionsResult:
    services.repo.resume(user.id, resume_id)
    services.repo.job(user.id, job_id)
    result = services.repo.latest_suggestions(user.id, resume_id, job_id)
    if result is None:
        raise ApiError(404, "no_suggestions", "Generate suggestions for this resume and job first.")
    return result


def _map(services: AppServices, owner_id: str, resume: ResumeRecord, job: JobRecord) -> dict[str, Any]:
    evidence = map_requirements(effective_tree(resume), job.requirements or [], transport=services.transport)
    services.repo.save_evidence(owner_id, resume.id, job.id, evidence)
    return _view(services, owner_id, resume, job).model_dump()


def _view(services: AppServices, owner_id: str, resume: ResumeRecord, job: JobRecord) -> EvidenceView:
    return evidence_view(
        resume.id,
        job.id,
        effective_tree(resume),
        job.requirements or [],
        services.repo.evidence(owner_id, resume.id, job.id),
        services.repo.statements(owner_id, resume.id, job.id),
    )
