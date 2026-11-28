"""Records behind the API, kept in memory until the Supabase tables exist.

Every lookup made for a request is scoped to the owner: another user's id is
indistinguishable from a missing one.
"""

import threading
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Any, Literal, TypeVar

from pydantic import BaseModel, Field

from app.schemas.chat import ChatSession
from app.schemas.resume import ResumeTree, SectionCorrection
from app.schemas.roles import TitleRecommendations
from app.schemas.tailoring import EvidenceMap, JDAnalysis, Requirement, SuggestionsResult
from app.storage.base import MasterResume, NotFoundError, StoredJD


def _new_id() -> str:
    return uuid.uuid4().hex


def _now() -> datetime:
    return datetime.now(UTC)


def _normalise_jd_text(text: str) -> str:
    return " ".join(text.casefold().split())


class ResumeRecord(BaseModel):
    id: str = Field(default_factory=_new_id)
    owner_id: str
    filename: str
    blob_key: str  # the master file; never rewritten
    parsed_tree: ResumeTree
    corrections: dict[str, SectionCorrection] = {}
    block_moves: dict[str, str] = {}  # content line id -> section id
    created_at: datetime = Field(default_factory=_now)


class JobRecord(BaseModel):
    id: str = Field(default_factory=_new_id)
    owner_id: str
    # The resume this JD was pasted for, when known; used only to detect a duplicate JD.
    resume_id: str | None = None
    text: str
    company: str = ""  # user-supplied: JDs don't reliably name the employer, so this isn't AI-extracted
    analysis: JDAnalysis | None = None
    # The working list: the JD's requirements once analysed, minus removals, plus user additions.
    requirements: list[Requirement] | None = None
    next_user_requirement: int = 0  # ids are never reused, so old statements cannot reattach
    created_at: datetime = Field(default_factory=_now)


class VersionRecord(BaseModel):
    """A tailored resume: the original file plus a change set. Never edited; edits make a new version."""

    id: str = Field(default_factory=_new_id)
    owner_id: str
    resume_id: str
    job_id: str
    original_blob_key: str
    change_set: dict[str, str]
    authorship: dict[str, str]  # bullet id -> "ai" or "user"
    export_blob_key: str
    export_warnings: list[dict[str, Any]]
    application_status: Literal["none", "submitted"] = "none"
    created_at: datetime = Field(default_factory=_now)

    @property
    def locked(self) -> bool:
        """Rule 5: a version linked to a submitted application is locked.

        There's no application-pipeline table yet (that needs docs/PRD.md section 8's status
        list, which hasn't been provided), so "submitted" stands in for "Applied or later"
        until the real tracker exists. Once locked, the record itself is never mutated again;
        the only way to make further changes is to duplicate it into a new, unlocked version.
        """
        return self.application_status == "submitted"


class TaskStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class TaskRecord(BaseModel):
    id: str = Field(default_factory=_new_id)
    owner_id: str
    kind: str
    # Set when the task is about one resume and/or job, so a resume/job deletion or retention
    # sweep can find and remove its cached result too (a task's `result` holds a full copy of
    # whatever it computed — evidence, suggestions, a JD analysis — so it needs the same
    # cleanup as the "real" record it's a cache of).
    resume_id: str | None = None
    job_id: str | None = None
    status: TaskStatus = TaskStatus.PENDING
    result: dict[str, Any] | None = None
    error: dict[str, str] | None = None
    created_at: datetime = Field(default_factory=_now)


R = TypeVar("R", ResumeRecord, JobRecord, VersionRecord, TaskRecord)


@dataclass
class DeletionCounts:
    """What was removed. blob_keys is for the caller to delete from file storage — the
    repository holds no file store of its own."""

    resumes: int = 0
    jobs: int = 0
    versions: int = 0
    tasks: int = 0
    blob_keys: set[str] = field(default_factory=set)

    def __add__(self, other: "DeletionCounts") -> "DeletionCounts":
        return DeletionCounts(
            resumes=self.resumes + other.resumes,
            jobs=self.jobs + other.jobs,
            versions=self.versions + other.versions,
            tasks=self.tasks + other.tasks,
            blob_keys=self.blob_keys | other.blob_keys,
        )


class InMemoryRepository:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._resumes: dict[str, ResumeRecord] = {}
        self._jobs: dict[str, JobRecord] = {}
        self._versions: dict[str, VersionRecord] = {}
        self._tasks: dict[str, TaskRecord] = {}
        self._suggestions: dict[tuple[str, str, str], SuggestionsResult] = {}
        self._title_recommendations: dict[tuple[str, str], TitleRecommendations] = {}
        self._evidence: dict[tuple[str, str, str], EvidenceMap] = {}
        self._statements: dict[tuple[str, str, str], dict[str, str]] = {}
        self._chats: dict[tuple[str, str, str], ChatSession] = {}

    # --- owner-scoped access for routes --------------------------------------

    def add_resume(self, record: ResumeRecord) -> ResumeRecord:
        return self._put(self._resumes, record)

    def resume(self, owner_id: str, resume_id: str) -> ResumeRecord:
        return self._owned(self._resumes, owner_id, resume_id, "resume")

    def update_resume(self, record: ResumeRecord) -> ResumeRecord:
        return self._put(self._resumes, record)

    def resumes_for_owner(self, owner_id: str) -> list[ResumeRecord]:
        with self._lock:
            records = [r for r in self._resumes.values() if r.owner_id == owner_id]
        return sorted(records, key=lambda r: r.created_at, reverse=True)

    def add_job(self, record: JobRecord) -> JobRecord:
        return self._put(self._jobs, record)

    def duplicate_job_for_resume(self, owner_id: str, resume_id: str, text: str) -> JobRecord | None:
        """An existing job for this resume whose JD text is the same, ignoring case and
        whitespace. Only ever used to tell the user, never to block or merge anything."""
        normalised = _normalise_jd_text(text)
        with self._lock:
            candidates = [j for j in self._jobs.values() if j.owner_id == owner_id and j.resume_id == resume_id]
        for job in sorted(candidates, key=lambda j: j.created_at):
            if _normalise_jd_text(job.text) == normalised:
                return job
        return None

    def job(self, owner_id: str, job_id: str) -> JobRecord:
        return self._owned(self._jobs, owner_id, job_id, "job")

    def add_version(self, record: VersionRecord) -> VersionRecord:
        return self._put(self._versions, record)

    def version(self, owner_id: str, version_id: str) -> VersionRecord:
        return self._owned(self._versions, owner_id, version_id, "version")

    def update_version(self, record: VersionRecord) -> VersionRecord:
        return self._put(self._versions, record)

    def versions_for_owner(self, owner_id: str) -> list[VersionRecord]:
        with self._lock:
            records = [v for v in self._versions.values() if v.owner_id == owner_id]
        return sorted(records, key=lambda v: v.created_at, reverse=True)

    def add_task(self, record: TaskRecord) -> TaskRecord:
        return self._put(self._tasks, record)

    def task(self, owner_id: str, task_id: str) -> TaskRecord:
        return self._owned(self._tasks, owner_id, task_id, "task")

    def update_job(self, record: JobRecord) -> JobRecord:
        return self._put(self._jobs, record)

    def update_task(self, task_id: str, **fields: Any) -> None:
        with self._lock:
            self._tasks[task_id] = self._tasks[task_id].model_copy(update=fields)

    def save_suggestions(self, owner_id: str, result: SuggestionsResult) -> None:
        with self._lock:
            self._suggestions[(owner_id, result.master_resume_id, result.jd_id)] = result

    def latest_suggestions(self, owner_id: str, resume_id: str, job_id: str) -> SuggestionsResult | None:
        with self._lock:
            return self._suggestions.get((owner_id, resume_id, job_id))

    def save_title_recommendations(self, owner_id: str, resume_id: str, result: TitleRecommendations) -> None:
        with self._lock:
            self._title_recommendations[(owner_id, resume_id)] = result

    def title_recommendations(self, owner_id: str, resume_id: str) -> TitleRecommendations | None:
        with self._lock:
            return self._title_recommendations.get((owner_id, resume_id))

    def save_evidence(self, owner_id: str, resume_id: str, job_id: str, evidence: EvidenceMap) -> None:
        with self._lock:
            self._evidence[(owner_id, resume_id, job_id)] = evidence

    def evidence(self, owner_id: str, resume_id: str, job_id: str) -> EvidenceMap | None:
        with self._lock:
            return self._evidence.get((owner_id, resume_id, job_id))

    def save_statements(self, owner_id: str, resume_id: str, job_id: str, statements: dict[str, str]) -> None:
        """User-authored text per requirement. Never sent to the LLM."""
        with self._lock:
            self._statements[(owner_id, resume_id, job_id)] = dict(statements)

    def statements(self, owner_id: str, resume_id: str, job_id: str) -> dict[str, str]:
        with self._lock:
            return dict(self._statements.get((owner_id, resume_id, job_id), {}))

    def chat_session(self, owner_id: str, resume_id: str, job_id: str) -> ChatSession:
        with self._lock:
            return self._chats.get((owner_id, resume_id, job_id), ChatSession())

    def save_chat_session(self, owner_id: str, resume_id: str, job_id: str, session: ChatSession) -> None:
        with self._lock:
            self._chats[(owner_id, resume_id, job_id)] = session

    # --- Deletion: "delete my data" and the retention sweep share this cascade ------------

    def delete_all_for_owner(self, owner_id: str) -> DeletionCounts:
        """Everything belonging to this user: resumes, jobs, versions, tasks, and every
        derived cache (evidence, suggestions, user statements, title recommendations)."""
        with self._lock:
            resume_ids = {r.id for r in self._resumes.values() if r.owner_id == owner_id}
            job_ids = {j.id for j in self._jobs.values() if j.owner_id == owner_id}
            return self._delete_locked(owner_id, resume_ids, job_ids)

    def delete_resume_cascade(self, owner_id: str, resume_id: str) -> DeletionCounts:
        """One resume and everything derived from it, for the retention sweep. Jobs are left
        alone (a job isn't resume-scoped) unless a version ties one to this resume."""
        with self._lock:
            return self._delete_locked(owner_id, {resume_id}, set())

    def delete_job_cascade(self, owner_id: str, job_id: str) -> DeletionCounts:
        with self._lock:
            return self._delete_locked(owner_id, set(), {job_id})

    def _delete_locked(self, owner_id: str, resume_ids: set[str], job_ids: set[str]) -> DeletionCounts:
        """Caller must hold self._lock. Deletes every record scoped to this owner and to any id
        in resume_ids or job_ids. A version matching on just one side pulls in the other (it
        pairs a resume with a job, so deleting either lets the version's partner id back in)."""
        versions = [
            v for v in self._versions.values() if v.owner_id == owner_id and (v.resume_id in resume_ids or v.job_id in job_ids)
        ]
        resume_ids = resume_ids | {v.resume_id for v in versions}
        job_ids = job_ids | {v.job_id for v in versions}

        counts = DeletionCounts()
        for version in versions:
            del self._versions[version.id]
            counts.versions += 1
            counts.blob_keys.add(version.export_blob_key)

        for resume_id in list(resume_ids):
            resume = self._resumes.get(resume_id)
            if resume is not None and resume.owner_id == owner_id:
                del self._resumes[resume_id]
                counts.resumes += 1
                counts.blob_keys.add(resume.blob_key)

        for job_id in list(job_ids):
            job = self._jobs.get(job_id)
            if job is not None and job.owner_id == owner_id:
                del self._jobs[job_id]
                counts.jobs += 1

        for task_id, task in list(self._tasks.items()):
            if task.owner_id == owner_id and (task.resume_id in resume_ids or task.job_id in job_ids):
                del self._tasks[task_id]
                counts.tasks += 1

        for store in (self._suggestions, self._evidence, self._statements, self._chats):
            for key in list(store):
                if key[0] == owner_id and (key[1] in resume_ids or key[2] in job_ids):
                    del store[key]
        for key in list(self._title_recommendations):
            if key[0] == owner_id and key[1] in resume_ids:
                del self._title_recommendations[key]

        return counts

    def resumes_without_versions_older_than(self, cutoff: datetime) -> list[ResumeRecord]:
        with self._lock:
            versioned = {v.resume_id for v in self._versions.values()}
            return [r for r in self._resumes.values() if r.id not in versioned and r.created_at < cutoff]

    def jobs_without_versions_older_than(self, cutoff: datetime) -> list[JobRecord]:
        with self._lock:
            versioned = {v.job_id for v in self._versions.values()}
            return [j for j in self._jobs.values() if j.id not in versioned and j.created_at < cutoff]

    # --- JDStore, for services (callers check ownership first) ---------------

    def get(self, jd_id: str) -> StoredJD:
        with self._lock:
            job = self._jobs.get(jd_id)
        if job is None:
            raise NotFoundError(f"job description {jd_id} not found")
        return StoredJD(id=job.id, text=job.text, analysis=job.analysis)

    def save_analysis(self, jd_id: str, analysis: JDAnalysis) -> None:
        with self._lock:
            job = self._jobs[jd_id]
            requirements = job.requirements if job.requirements is not None else analysis.requirements()
            self._jobs[jd_id] = job.model_copy(update={"analysis": analysis, "requirements": requirements})

    # --- helpers -------------------------------------------------------------

    def _put(self, table: dict[str, R], record: R) -> R:
        with self._lock:
            table[record.id] = record
        return record

    def _owned(self, table: dict[str, R], owner_id: str, record_id: str, kind: str) -> R:
        with self._lock:
            record = table.get(record_id)
        if record is None or record.owner_id != owner_id:
            raise NotFoundError(f"{kind} not found")
        return record


class SingleResumeStore:
    """ResumeStore over one already-authorised record, for generate_suggestions."""

    def __init__(self, master: MasterResume) -> None:
        self._master = master

    def get_master(self, master_resume_id: str) -> MasterResume:
        if master_resume_id != self._master.id:
            raise NotFoundError(f"master resume {master_resume_id} not found")
        return self._master
