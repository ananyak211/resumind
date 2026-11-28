"""In-memory stores for tests and local runs until Supabase is wired up."""

from collections.abc import Iterable

from app.schemas.tailoring import JDAnalysis
from app.storage.base import MasterResume, NotFoundError, StoredJD


class InMemoryResumeStore:
    def __init__(self, resumes: Iterable[MasterResume] = ()) -> None:
        self._resumes = {resume.id: resume for resume in resumes}

    def get_master(self, master_resume_id: str) -> MasterResume:
        try:
            return self._resumes[master_resume_id]
        except KeyError:
            raise NotFoundError(f"master resume {master_resume_id} not found") from None


class InMemoryJDStore:
    def __init__(self, jds: Iterable[StoredJD] = ()) -> None:
        self._jds = {jd.id: jd for jd in jds}

    def get(self, jd_id: str) -> StoredJD:
        try:
            return self._jds[jd_id]
        except KeyError:
            raise NotFoundError(f"job description {jd_id} not found") from None

    def save_analysis(self, jd_id: str, analysis: JDAnalysis) -> None:
        self._jds[jd_id] = self.get(jd_id).model_copy(update={"analysis": analysis})
