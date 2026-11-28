from collections.abc import Iterator
from enum import StrEnum

from pydantic import BaseModel, Field, computed_field


class SectionType(StrEnum):
    SUMMARY = "summary"
    EXPERIENCE = "experience"
    EDUCATION = "education"
    SKILLS = "skills"
    PROJECTS = "projects"
    OTHER = "other"


class DetectionMethod(StrEnum):
    STYLE = "style"
    TEXT = "text"
    NONE = "none"


class BlockKind(StrEnum):
    SECTION_HEADING = "section_heading"
    ROLE_HEADING = "role_heading"
    BULLET = "bullet"
    TEXT = "text"


class TableCellRef(BaseModel):
    """Position of a cell in document.tables[table_index].rows[row_index].cells."""

    table_index: int
    row_index: int
    cell_index: int


class SectionCorrection(BaseModel):
    """A user's fix to one parsed section."""

    type: SectionType | None = None
    confirmed: bool = False


class Location(BaseModel):
    """Where a block lives in the original document.

    Without `table`, paragraph_index indexes document.paragraphs. With `table`,
    it indexes the paragraphs of that cell.
    """

    paragraph_index: int
    table: TableCellRef | None = None
    run_indexes: list[int]


class Block(BaseModel):
    id: str
    kind: BlockKind
    text: str
    location: Location
    # True when some of the paragraph's text is outside its direct runs
    # (e.g. inside a hyperlink), so run-level edits cannot cover all of it.
    text_outside_runs: bool = False


class Role(BaseModel):
    id: str
    header: list[Block]
    bullets: list[Block]


class Section(BaseModel):
    id: str
    type: SectionType
    heading: Block | None
    detected_by: DetectionMethod
    confidence: float = Field(ge=0.0, le=1.0)
    needs_review: bool
    review_reasons: list[str]
    roles: list[Role] = []
    blocks: list[Block] = []

    def iter_blocks(self) -> Iterator[Block]:
        if self.heading is not None:
            yield self.heading
        for role in self.roles:
            yield from role.header
            yield from role.bullets
        yield from self.blocks


class ResumeTree(BaseModel):
    sections: list[Section]
    warnings: list[str]

    def iter_blocks(self) -> Iterator[Block]:
        for section in self.sections:
            yield from section.iter_blocks()

    @computed_field  # one flag the frontend can show a banner for, instead of scanning every section
    @property
    def needs_review(self) -> bool:
        return any(section.needs_review for section in self.sections)


class ChangeWarning(BaseModel):
    """A change that was skipped (applied=False) or applied with something lost."""

    block_id: str
    applied: bool
    message: str
