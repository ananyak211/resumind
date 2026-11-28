"""Storage interfaces. The Supabase implementation comes with the data-model task."""

from pathlib import Path
from typing import Protocol

from pydantic import BaseModel

from app.schemas.resume import ResumeTree
from app.schemas.tailoring import JDAnalysis


class NotFoundError(LookupError):
    pass


class MasterResume(BaseModel):
    id: str
    path: Path  # original file; read-only
    tree: ResumeTree | None = None  # stored parse, if any


class StoredJD(BaseModel):
    id: str
    text: str
    analysis: JDAnalysis | None = None


class ResumeStore(Protocol):
    def get_master(self, master_resume_id: str) -> MasterResume: ...


class JDStore(Protocol):
    def get(self, jd_id: str) -> StoredJD: ...

    def save_analysis(self, jd_id: str, analysis: JDAnalysis) -> None: ...
