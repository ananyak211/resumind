"""Parse a DOCX resume into a ResumeTree without modifying the file."""

import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

from docx import Document
from docx.document import Document as DocxDocument
from docx.oxml.ns import qn
from docx.styles.style import ParagraphStyle
from docx.table import Table
from docx.text.paragraph import Paragraph

from app.schemas.resume import (
    Block,
    BlockKind,
    DetectionMethod,
    Location,
    ResumeTree,
    Role,
    Section,
    SectionType,
    TableCellRef,
)

LOW_CONFIDENCE_THRESHOLD = 0.6
MAX_HEADING_WORDS = 6
MAX_PREAMBLE_BLOCKS = 6

GLYPH_BULLETS = ("•", "●", "▪", "◦", "‣", "■", "□", "➢", "✓")
DASH_BULLETS = ("-", "–", "—", "*")

HEADING_KEYWORDS: dict[SectionType, tuple[str, ...]] = {
    SectionType.SUMMARY: (
        "summary",
        "professional summary",
        "profile",
        "professional profile",
        "about me",
        "objective",
        "career objective",
        "overview",
    ),
    SectionType.EXPERIENCE: (
        "experience",
        "work experience",
        "professional experience",
        "work history",
        "employment",
        "employment history",
        "career history",
    ),
    SectionType.EDUCATION: ("education", "academic background", "academics"),
    SectionType.SKILLS: (
        "skills",
        "technical skills",
        "core competencies",
        "competencies",
        "technologies",
    ),
    SectionType.PROJECTS: ("projects", "personal projects", "selected projects", "key projects"),
    SectionType.OTHER: (
        "certifications",
        "certificates",
        "awards",
        "honors",
        "publications",
        "volunteering",
        "volunteer experience",
        "languages",
        "interests",
        "references",
    ),
}


@dataclass(frozen=True)
class _Located:
    paragraph: Paragraph
    location: Location
    block_id: str


@dataclass(frozen=True)
class _HeadingMatch:
    section_type: SectionType
    confidence: float
    detected_by: DetectionMethod
    reasons: tuple[str, ...] = ()


@dataclass
class _RawSection:
    heading: Block | None
    match: _HeadingMatch
    level: int | None = None
    blocks: list[Block] = field(default_factory=list)


def parse_docx(path: str | Path) -> ResumeTree:
    document = Document(str(path))
    warnings: list[str] = []
    located = list(_iter_paragraphs(document, warnings))
    raw_sections = _split_sections(located)
    any_heading = any(raw.heading is not None for raw in raw_sections)
    sections = [_finish_section(raw, any_heading) for raw in raw_sections if raw.heading or raw.blocks]
    return ResumeTree(sections=sections, warnings=warnings)


def resolve_paragraph(document: DocxDocument, location: Location) -> Paragraph:
    """Return the paragraph a Location points to in an opened document."""
    if location.table is None:
        return document.paragraphs[location.paragraph_index]
    ref = location.table
    cell = document.tables[ref.table_index].rows[ref.row_index].cells[ref.cell_index]
    return cell.paragraphs[location.paragraph_index]


# --- Walking the document ---------------------------------------------------


def _iter_paragraphs(document: DocxDocument, warnings: list[str]) -> Iterator[_Located]:
    paragraph_index = 0
    table_index = 0
    for child in document.element.body.iterchildren():
        if child.tag == qn("w:p"):
            paragraph = Paragraph(child, document)
            location = _location(paragraph, paragraph_index)
            yield _Located(paragraph, location, f"p{paragraph_index}")
            paragraph_index += 1
        elif child.tag == qn("w:tbl"):
            yield from _iter_table(Table(child, document), table_index, warnings)
            table_index += 1
        elif child.tag == qn("w:sdt"):
            warnings.append("Skipped a content control in the document body; its text was not parsed.")


def _iter_table(table: Table, table_index: int, warnings: list[str]) -> Iterator[_Located]:
    seen_cells: set[object] = set()
    for row_index, row in enumerate(table.rows):
        for cell_index, cell in enumerate(row.cells):
            if cell._tc in seen_cells:  # merged cells repeat the same element
                continue
            seen_cells.add(cell._tc)
            ref = TableCellRef(table_index=table_index, row_index=row_index, cell_index=cell_index)
            prefix = f"t{table_index}r{row_index}c{cell_index}"
            if cell.tables:
                warnings.append(f"Skipped a nested table in cell {prefix}; its text was not parsed.")
            for paragraph_index, paragraph in enumerate(cell.paragraphs):
                location = _location(paragraph, paragraph_index, ref)
                yield _Located(paragraph, location, f"{prefix}p{paragraph_index}")


def _location(paragraph: Paragraph, index: int, table: TableCellRef | None = None) -> Location:
    run_indexes = [i for i, run in enumerate(paragraph.runs) if run.text]
    return Location(paragraph_index=index, table=table, run_indexes=run_indexes)


# --- Sections ---------------------------------------------------------------


def _split_sections(located: list[_Located]) -> list[_RawSection]:
    preamble = _HeadingMatch(SectionType.OTHER, 1.0, DetectionMethod.NONE)
    sections = [_RawSection(heading=None, match=preamble)]
    for item in located:
        text = item.paragraph.text.strip()
        if not text:
            continue
        match = _match_heading(item.paragraph, text, sections[-1].level)
        if match is not None:
            heading = _block(item, BlockKind.SECTION_HEADING)
            level = _heading_level(item.paragraph)
            sections.append(_RawSection(heading=heading, match=match, level=level))
            continue
        kind = BlockKind.BULLET if _is_list_item(item.paragraph, text) else BlockKind.TEXT
        sections[-1].blocks.append(_block(item, kind))
    return sections


def _finish_section(raw: _RawSection, any_heading: bool) -> Section:
    confidence = raw.match.confidence
    reasons = list(raw.match.reasons)
    roles: list[Role] = []
    blocks = raw.blocks

    if raw.heading is None:
        confidence, reasons = _preamble_confidence(raw.blocks, any_heading)
    elif raw.match.section_type is SectionType.EXPERIENCE:
        roles, blocks = group_roles(raw.blocks), []
        if not any(block.kind is BlockKind.BULLET for block in raw.blocks):
            confidence = min(confidence, 0.5)
            reasons.append("No bullet points found, so roles could not be separated from their details.")

    section_id = f"sec-{raw.heading.id}" if raw.heading else "sec-preamble"
    return Section(
        id=section_id,
        type=raw.match.section_type,
        heading=raw.heading,
        detected_by=raw.match.detected_by,
        confidence=confidence,
        needs_review=confidence < LOW_CONFIDENCE_THRESHOLD,
        review_reasons=reasons,
        roles=roles,
        blocks=blocks,
    )


def _preamble_confidence(blocks: list[Block], any_heading: bool) -> tuple[float, list[str]]:
    if not any_heading:
        return 0.0, ["No section headings were detected in the document."]
    if len(blocks) > MAX_PREAMBLE_BLOCKS or any(b.kind is BlockKind.BULLET for b in blocks):
        return 0.4, ["Content before the first heading looks like an unlabelled section."]
    return 1.0, []


def group_roles(blocks: list[Block]) -> list[Role]:
    """A run of non-bullet lines starts a role; the bullets that follow belong to it."""
    roles: list[Role] = []
    for block in blocks:
        starts_role = block.kind is not BlockKind.BULLET and (not roles or roles[-1].bullets)
        if starts_role or not roles:
            roles.append(Role(id=f"role-{block.id}", header=[], bullets=[]))
        if block.kind is BlockKind.BULLET:
            roles[-1].bullets.append(block)
        else:
            roles[-1].header.append(block.model_copy(update={"kind": BlockKind.ROLE_HEADING}))
    return roles


def _block(item: _Located, kind: BlockKind) -> Block:
    run_text = "".join(item.paragraph.runs[i].text for i in item.location.run_indexes)
    return Block(
        id=item.block_id,
        kind=kind,
        text=item.paragraph.text,
        location=item.location,
        text_outside_runs=run_text != item.paragraph.text,
    )


# --- Heading detection ------------------------------------------------------


def _match_heading(paragraph: Paragraph, text: str, current_level: int | None) -> _HeadingMatch | None:
    if _is_list_item(paragraph, text):
        return None
    candidate = _heading_candidate(text)
    keyword_types, exact = _match_keywords(candidate) if candidate else ((), False)

    level = _heading_level(paragraph)
    if level is not None:
        # A deeper heading with no section name (e.g. a job title) belongs to the current section.
        if not keyword_types and current_level is not None and level > current_level:
            return None
        return _styled_match(keyword_types, exact)
    if not keyword_types:
        return None
    if len(keyword_types) > 1:
        return _ambiguous_match(DetectionMethod.TEXT, keyword_types)
    confidence = 0.85 if _looks_emphasised(paragraph, text) else 0.65
    if not exact:
        confidence -= 0.15
    return _HeadingMatch(keyword_types[0], round(confidence, 2), DetectionMethod.TEXT)


def _styled_match(keyword_types: tuple[SectionType, ...], exact: bool) -> _HeadingMatch:
    if not keyword_types:
        reason = "Heading style found, but its text does not match a known section."
        return _HeadingMatch(SectionType.OTHER, 0.4, DetectionMethod.STYLE, (reason,))
    if len(keyword_types) > 1:
        return _ambiguous_match(DetectionMethod.STYLE, keyword_types)
    return _HeadingMatch(keyword_types[0], 1.0 if exact else 0.9, DetectionMethod.STYLE)


def _ambiguous_match(method: DetectionMethod, types: tuple[SectionType, ...]) -> _HeadingMatch:
    names = ", ".join(t.value for t in types)
    reason = f"Heading matches more than one section type ({names})."
    return _HeadingMatch(SectionType.OTHER, 0.4, method, (reason,))


def _heading_candidate(text: str) -> str | None:
    """Normalised heading text, or None if the line reads like content."""
    stripped = text.strip().rstrip(":").strip()
    if any(mark in stripped for mark in (":", "|", ",", ".")):
        return None
    if len(stripped.split()) > MAX_HEADING_WORDS:
        return None
    normalised = stripped.lower().replace("&", " and ")
    return " ".join(re.sub(r"[^a-z ]", " ", normalised).split())


def _match_keywords(candidate: str) -> tuple[tuple[SectionType, ...], bool]:
    """Section types whose keywords appear in the candidate, and whether one matched exactly."""
    for section_type, keywords in HEADING_KEYWORDS.items():
        if candidate in keywords:
            return (section_type,), True
    padded = f" {candidate} "
    partial = tuple(
        section_type
        for section_type, keywords in HEADING_KEYWORDS.items()
        if section_type is not SectionType.OTHER and any(f" {k} " in padded for k in keywords)
    )
    return partial, False


def _heading_level(paragraph: Paragraph) -> int | None:
    """Level of the nearest "Heading N" style in the style chain, or None."""
    for style in _style_chain(paragraph):
        name = style.name or ""
        if name.startswith("Heading"):
            digits = name.removeprefix("Heading").strip()
            return int(digits) if digits.isdigit() else 1
    return None


def _looks_emphasised(paragraph: Paragraph, text: str) -> bool:
    if text.isupper():
        return True
    runs = [run for run in paragraph.runs if run.text.strip()]
    style_bold = any(style.font.bold for style in _style_chain(paragraph))
    return bool(runs) and all(run.bold or (run.bold is None and style_bold) for run in runs)


def _is_list_item(paragraph: Paragraph, text: str) -> bool:
    p_pr = paragraph._p.pPr
    if p_pr is not None and p_pr.numPr is not None:
        return True
    for style in _style_chain(paragraph):
        style_p_pr = style.element.pPr
        if style_p_pr is not None and style_p_pr.numPr is not None:
            return True
    stripped = text.lstrip()
    if stripped.startswith(GLYPH_BULLETS):
        return True
    return len(stripped) > 1 and stripped[0] in DASH_BULLETS and stripped[1].isspace()


def _style_chain(paragraph: Paragraph) -> Iterator[ParagraphStyle]:
    style = paragraph.style
    while style is not None:
        yield style
        style = style.base_style
