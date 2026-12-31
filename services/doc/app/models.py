"""Pydantic models for the resume content JSON (PRD 16.4). Must stay in exact structural sync
with frontend/lib/types/resume-content.ts's Zod schemas - this is the one shape every later
module (editor, tailoring, export) reads and writes.
"""

from pydantic import BaseModel, Field


class Anchor(BaseModel):
    paragraph: int = Field(ge=0)
    runs: list[int]
    style: str
    line_budget_chars: int = Field(gt=0)


class Bullet(BaseModel):
    id: str
    text: str
    anchor: Anchor


class Entry(BaseModel):
    id: str
    title: str
    org: str
    location: str
    start: str  # "YYYY-MM"
    end: str  # "YYYY-MM" or "present"
    bullets: list[Bullet] = Field(default_factory=list)


class Section(BaseModel):
    id: str
    kind: str
    heading: str
    order: int
    entries: list[Entry] = Field(default_factory=list)


class Contact(BaseModel):
    name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    links: list[str] = Field(default_factory=list)


class ResumeContent(BaseModel):
    contact: Contact
    sections: list[Section]


class ParseWarning(BaseModel):
    code: str
    message: str
    section_id: str | None = None
    entry_id: str | None = None
    field: str | None = None
    """A low-confidence classification the parse review screen should highlight (PRD M1-7)."""


class ParseResult(BaseModel):
    content: ResumeContent
    mode: str  # "native" | "template" (PRD M1-4)
    warnings: list[ParseWarning] = Field(default_factory=list)
