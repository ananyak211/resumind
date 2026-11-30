"""Request and response bodies for the HTTP API."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

from app.schemas.resume import ResumeTree, SectionCorrection
from app.storage.repository import TaskStatus


class ResumeResponse(BaseModel):
    id: str
    filename: str
    tree: ResumeTree  # sections carry confidence, needs_review and review_reasons


class ProfileUpdate(BaseModel):
    sections: dict[str, SectionCorrection] = {}  # section id -> correction
    moves: dict[str, str] = {}  # content line id -> section id to move it to


class JobCreate(BaseModel):
    # Which resume this JD is for, when the caller knows it yet; used only to detect a
    # duplicate JD for that resume. A JD can still be created without one.
    resume_id: str | None = None
    text: str
    company: str  # required: JDs don't reliably name the employer, so we ask rather than extract it


class JobUrlFetch(BaseModel):
    url: str


class JobUrlFetched(BaseModel):
    text: str
    # A rough, optional guess at the employer from the page itself (e.g. og:site_name) -
    # always just a suggestion the user can overwrite; never the final company value.
    suggested_company: str | None


class TaskAccepted(BaseModel):
    task_id: str
    status: TaskStatus
    status_url: str


class JobAccepted(TaskAccepted):
    job_id: str
    # True when this resume already has a job with the same JD text (whitespace/case aside).
    # Informational only: a new job is still created and analysed like any other.
    duplicate: bool = False


class SuggestionsRequest(BaseModel):
    resume_id: str
    job_id: str


class VersionCreate(BaseModel):
    resume_id: str
    job_id: str
    changes: dict[str, str]  # bullet id -> final text to write
    # bullet id -> who wrote the final text. Missing entries default to "ai", which must
    # then match the suggestion exactly (rule 7). "user" text is the user's own edit and
    # is written as given; apply_changes still applies its own safety checks to it.
    authorship: dict[str, Literal["ai", "user"]] = {}


ApplicationStatus = Literal["none", "submitted"]


class VersionResponse(BaseModel):
    id: str
    resume_id: str
    job_id: str
    change_set: dict[str, str]
    authorship: dict[str, Literal["ai", "user"]]
    export_warnings: list[dict[str, Any]]
    application_status: ApplicationStatus
    locked: bool  # rule 5: linked to a submitted application; content is frozen, duplicate to edit
    download_url: str
    created_at: datetime


class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus


class TaskResponse(BaseModel):
    id: str
    kind: str
    status: TaskStatus
    result: dict[str, Any] | None
    error: dict[str, str] | None


RequirementCategory = Literal["required", "preferred", "responsibility", "tool", "added"]
EvidenceStatus = Literal["matched", "rephrasable", "not_supported", "unchecked"]

MAX_JD_CHARACTERS = 15_000
MAX_REQUIREMENT_CHARACTERS = 200
MAX_REQUIREMENTS = 100
MAX_STATEMENT_CHARACTERS = 500
MAX_COMPANY_CHARACTERS = 200


class RequirementView(BaseModel):
    id: str
    text: str
    category: RequirementCategory
    source: Literal["jd", "user"]


class JobResponse(BaseModel):
    id: str
    company: str
    ready: bool  # False until the JD analysis task has finished
    role_title: str | None  # from the JD analysis, once ready
    requirements: list[RequirementView] | None


class RequirementsEdit(BaseModel):
    remove: list[str] = []  # requirement ids
    add: list[str] = []  # requirement texts typed by the user


class SupportingLine(BaseModel):
    bullet_id: str
    text: str


class UserStatement(BaseModel):
    """Text the user wrote themselves for an unsupported requirement. Never produced or edited by AI."""

    text: str
    author: Literal["user"] = "user"


class EvidenceItem(BaseModel):
    requirement: RequirementView
    status: EvidenceStatus  # "unchecked": added or changed since the last mapping
    reason: str | None
    supporting: list[SupportingLine]
    statement: UserStatement | None


class EvidenceView(BaseModel):
    resume_id: str
    job_id: str
    mapped: bool  # whether any mapping has been run for this resume and job
    items: list[EvidenceItem]


class StatementsUpdate(BaseModel):
    statements: dict[str, str]  # requirement id -> text; empty text removes it


class ResumeSummary(BaseModel):
    """One row of the Resume Library: the master resume itself."""

    id: str
    filename: str
    created_at: datetime


class LibraryVersion(BaseModel):
    """One row of the Resume Library: a tailored version."""

    id: str
    resume_id: str
    resume_filename: str
    job_id: str
    company: str
    role_title: str | None
    accepted_changes: int
    application_status: ApplicationStatus
    locked: bool
    download_url: str
    created_at: datetime


class DeletionSummary(BaseModel):
    """What "Delete my data" removed. Counts, not content — nothing here can carry resume text."""

    resumes_deleted: int
    jobs_deleted: int
    versions_deleted: int
    tasks_deleted: int
    files_deleted: int
