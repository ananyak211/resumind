"""DOCX -> ResumeContent (PRD M1-3). Pure code, no LLM: reads paragraphs and runs, classifies
contact block / section headings / entries / bullets, and anchors every bullet to exactly the
paragraph/run it came from so a later edit (Module 2) can change its text in place without
touching anything else.

Classification is heuristic (style name first, then bold/caps/length/date-range signals on the
text itself) - real resumes vary too much for anything else to be reliable without a model, and
PRD 17.1 only puts the LLM in the fact-ledger and JD-analysis steps, not here. The parse review
screen (M1-7) is where a human corrects whatever this guesses wrong; `warnings` on the result
flag exactly where confidence was low, so the review screen knows what to highlight.
"""

import uuid

from docx import Document
from docx.text.paragraph import Paragraph

from app.models import Bullet, Contact, Entry, ParseResult, ParseWarning, ResumeContent, Section
from app.parsing.patterns import (
    EMAIL_RE,
    PHONE_RE,
    URL_RE,
    classify_section_kind,
    contains_date,
    looks_like_bullet_text,
    split_entry_header,
    strip_bullet_glyph,
)

MAX_CONTACT_SCAN_PARAGRAPHS = 6
DEFAULT_FONT_SIZE_PT = 11.0
AVG_CHAR_WIDTH_FACTOR = 0.52  # rough average glyph width as a fraction of font size, proportional fonts
EMU_PER_POINT = 12700


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _is_bullet_style(paragraph: Paragraph) -> bool:
    style_name = (paragraph.style.name or "").lower()
    return "list" in style_name or "bullet" in style_name


def _is_heading_style(paragraph: Paragraph) -> bool:
    style_name = (paragraph.style.name or "").lower()
    return "heading" in style_name or style_name == "title"


def _is_bold(paragraph: Paragraph) -> bool:
    runs = [r for r in paragraph.runs if r.text.strip()]
    if not runs:
        return False
    return bool(runs[0].bold)


def _looks_like_section_heading(paragraph: Paragraph) -> bool:
    text = paragraph.text.strip()
    if not text or looks_like_bullet_text(text):
        return False
    if _is_heading_style(paragraph):
        return True
    if len(text) > 40 or contains_date(text):
        return False
    alpha = [c for c in text if c.isalpha()]
    if not alpha:
        return False
    upper_ratio = sum(1 for c in alpha if c.isupper()) / len(alpha)
    return upper_ratio > 0.7 and _is_bold(paragraph)


def _looks_like_entry_header(paragraph: Paragraph) -> bool:
    text = paragraph.text.strip()
    if not text or looks_like_bullet_text(text):
        return False
    if contains_date(text):
        return True
    return len(text) <= 100 and _is_bold(paragraph)


def _font_size_pt(paragraph: Paragraph) -> float:
    for run in paragraph.runs:
        if run.font.size is not None:
            return run.font.size.pt
    if paragraph.style.font.size is not None:
        return paragraph.style.font.size.pt
    return DEFAULT_FONT_SIZE_PT


def _line_budget_chars(paragraph: Paragraph, section) -> int:
    """How many characters this bullet's line can hold before wrapping - an approximation of
    actual rendered width (page width minus margins, divided by an average glyph width for the
    resolved font size), not a pixel-perfect layout computation. Used by the fidelity check
    (M2-7) and the rewrite length budget (V7) later on."""
    usable_width_pt = (section.page_width - section.left_margin - section.right_margin) / EMU_PER_POINT
    avg_char_width_pt = _font_size_pt(paragraph) * AVG_CHAR_WIDTH_FACTOR
    return max(20, int(usable_width_pt / avg_char_width_pt))


def _parse_contact(paragraphs: list[Paragraph]) -> tuple[Contact, int]:
    """Scans the first few paragraphs for a name/email/phone/links block. Returns the contact
    and the index of the first paragraph *after* the contact block."""
    name = ""
    email = ""
    phone = ""
    links: list[str] = []
    consumed = 0

    for paragraph in paragraphs[:MAX_CONTACT_SCAN_PARAGRAPHS]:
        text = paragraph.text.strip()
        if not text:
            consumed += 1
            continue
        if _looks_like_section_heading(paragraph):
            break

        found_email = EMAIL_RE.search(text)
        found_url = URL_RE.findall(text)
        found_phone = PHONE_RE.search(text) if not found_email else None

        if found_email:
            email = found_email.group(0)
        if found_phone:
            phone = found_phone.group(0)
        links.extend(found_url)

        if not name and not found_email and not found_url and not found_phone:
            name = text

        consumed += 1

    return Contact(name=name, email=email, phone=phone, location="", links=links), consumed


def parse_docx(path: str) -> ParseResult:
    document = Document(path)
    paragraphs = list(document.paragraphs)
    section_geometry = document.sections[0]

    contact, start_index = _parse_contact(paragraphs)

    sections: list[Section] = []
    warnings: list[ParseWarning] = []
    current_section: Section | None = None
    current_entry: Entry | None = None
    section_order = 0

    def ensure_entry() -> Entry:
        nonlocal current_entry
        if current_entry is None:
            current_entry = Entry(id=_new_id("ent"), title="", org="", location="", start="", end="", bullets=[])
            current_section.entries.append(current_entry)
        return current_entry

    for index in range(start_index, len(paragraphs)):
        paragraph = paragraphs[index]
        text = paragraph.text.strip()
        if not text:
            continue

        if _looks_like_section_heading(paragraph):
            section_order += 1
            current_section = Section(
                id=_new_id("sec"),
                kind=classify_section_kind(text),
                heading=text,
                order=section_order,
                entries=[],
            )
            sections.append(current_section)
            current_entry = None
            continue

        if current_section is None:
            # Content before any recognised heading (rare): file it under an implicit section
            # rather than silently dropping it.
            section_order += 1
            current_section = Section(id=_new_id("sec"), kind="other", heading="", order=section_order, entries=[])
            sections.append(current_section)
            warnings.append(
                ParseWarning(
                    code="content_before_heading",
                    message="Found content before any section heading.",
                    section_id=current_section.id,
                )
            )

        if _is_bullet_style(paragraph) or looks_like_bullet_text(text):
            entry = ensure_entry()
            bullet_text = strip_bullet_glyph(text)
            entry.bullets.append(
                Bullet(
                    id=_new_id("b"),
                    text=bullet_text,
                    anchor={
                        "paragraph": index,
                        "runs": list(range(len(paragraph.runs))),
                        "style": paragraph.style.name or "Normal",
                        "line_budget_chars": _line_budget_chars(paragraph, section_geometry),
                    },
                )
            )
            continue

        if _looks_like_entry_header(paragraph):
            title, org, location, start, end = split_entry_header(text)
            current_entry = Entry(
                id=_new_id("ent"),
                title=title,
                org=org,
                location=location,
                start=start,
                end=end,
                bullets=[],
            )
            current_section.entries.append(current_entry)
            if not start:
                warnings.append(
                    ParseWarning(
                        code="low_confidence_dates",
                        message=f'Could not find a date range in "{text}".',
                        entry_id=current_entry.id,
                        field="start",
                    )
                )
            if not org:
                warnings.append(
                    ParseWarning(
                        code="low_confidence_org",
                        message=f'Could not split "{text}" into a title and an organisation.',
                        entry_id=current_entry.id,
                        field="org",
                    )
                )
            continue

        # A plain text line that's neither a heading, an entry header, nor a bullet - most
        # often a second line of context (e.g. a summary paragraph, or an entry's location on
        # its own line). Attach it to the current entry as a bullet-less text line so it isn't
        # silently dropped; the review screen surfaces it for a human to re-file if needed.
        entry = ensure_entry()
        entry.bullets.append(
            Bullet(
                id=_new_id("b"),
                text=text,
                anchor={
                    "paragraph": index,
                    "runs": list(range(len(paragraph.runs))),
                    "style": paragraph.style.name or "Normal",
                    "line_budget_chars": _line_budget_chars(paragraph, section_geometry),
                },
            )
        )
        warnings.append(
            ParseWarning(
                code="unclassified_line",
                message=f'Line "{text}" did not clearly match a heading, entry, or bullet pattern.',
                entry_id=entry.id,
            )
        )

    return ParseResult(content=ResumeContent(contact=contact, sections=sections), mode="native", warnings=warnings)
