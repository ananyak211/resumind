"""PDF -> ResumeContent, in "template mode" (PRD M1-4). There are no DOCX paragraphs/runs to
anchor to, so every bullet's anchor is synthetic: Module 2 re-lays the content out into one of
its own ATS-safe templates rather than editing the original file in place (the user is told
this explicitly - "a DOCX keeps their exact format").

Uses PyMuPDF to read text with position and font info, detects a two-column layout by
clustering block x-positions, and reorders reading to column-major (left column top-to-bottom,
then the next column) when a real second column is found.
"""

import unicodedata
import uuid

import pymupdf as fitz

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

MAX_CONTACT_SCAN_LINES = 6
# Template mode re-lays content into one of Module 2's own templates, so an original-document
# line width doesn't apply here; this is a provisional budget for a typical single-column,
# 10.5pt, 0.5in-margin template, good enough for the parse review screen - Module 2 recomputes
# it for real once a template and font size are actually chosen.
TEMPLATE_LINE_BUDGET_CHARS = 95
COLUMN_GAP_RATIO = 0.08  # fraction of page width that counts as a real column gap, not noise


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


class _Line:
    __slots__ = ("text", "bold", "size", "x0", "y0", "is_bullet")

    def __init__(self, text: str, bold: bool, size: float, x0: float, y0: float, is_bullet: bool = False) -> None:
        self.text = text
        self.bold = bold
        self.size = size
        self.x0 = x0
        self.y0 = y0
        self.is_bullet = is_bullet


def _is_glyph_marker(text: str) -> bool:
    """True for a PyMuPDF "line" that is just a bullet glyph rendered as its own line - common
    PDF writers (including LibreOffice's exporter) put the glyph and its bullet's text on
    separate "lines" within the same block, often using a Private Use Area or symbol codepoint
    (e.g. U+F0B7) rather than a plain "•"."""
    text = text.strip()
    if not text or len(text) > 2:
        return False
    return all(0xE000 <= ord(ch) <= 0xF8FF or unicodedata.category(ch)[0] in ("P", "S") for ch in text)


def _raw_lines(block: dict) -> list[tuple[str, bool, float, float, float]]:
    """(text, bold, size, x0, y0) for each of a block's own PyMuPDF "lines", unmerged."""
    raw = []
    for line in block.get("lines", []):
        spans = line.get("spans", [])
        text = "".join(span.get("text", "") for span in spans).strip()
        if not text:
            continue
        bold = any("bold" in span.get("font", "").lower() or (span.get("flags", 0) & 2**4) for span in spans)
        size = max((span.get("size", 0.0) for span in spans), default=0.0)
        x0 = min((span.get("bbox", line.get("bbox"))[0] for span in spans), default=line["bbox"][0])
        y0 = line["bbox"][1]
        raw.append((text, bold, size, x0, y0))
    return raw


def _extract_lines(page: fitz.Page) -> list[_Line]:
    """One `_Line` per logical paragraph/bullet. A single wrapped bullet or role header is
    usually one PyMuPDF block but several of PyMuPDF's own "lines" (one per visual line after
    word-wrap) - and a block can also hold *several* bullets glued together, each introduced by
    its own glyph-marker line (see `_is_glyph_marker`). So a block with no markers is one logical
    line (its wrapped lines joined back together); a block with markers is split into one
    logical line per marker, each made of the lines between it and the next marker."""
    lines: list[_Line] = []
    page_dict = page.get_text("dict")

    for block in page_dict.get("blocks", []):
        if block.get("type") != 0:  # not a text block (e.g. an image)
            continue

        raw = _raw_lines(block)
        has_marker = any(_is_glyph_marker(text) for text, *_ in raw)

        groups: list[list[tuple[str, bool, float, float, float]]] = []
        group_is_bullet: list[bool] = []

        if not has_marker:
            # A plain paragraph (role header, section heading, ...), possibly word-wrapped
            # across several of PyMuPDF's own "lines" - join them all back into one.
            non_empty = [item for item in raw if item[0]]
            if non_empty:
                groups.append(non_empty)
                group_is_bullet.append(False)
        else:
            for text, bold, size, x0, y0 in raw:
                if _is_glyph_marker(text):
                    groups.append([])
                    group_is_bullet.append(True)
                elif groups:
                    groups[-1].append((text, bold, size, x0, y0))
                else:
                    # Content before the block's first marker (rare) - its own, non-bullet group.
                    groups.append([(text, bold, size, x0, y0)])
                    group_is_bullet.append(False)

        for group, is_bullet in zip(groups, group_is_bullet, strict=True):
            if not group:
                continue
            text = " ".join(item[0] for item in group).strip()
            if not text:
                continue
            bold = any(item[1] for item in group)
            size = max(item[2] for item in group)
            x0 = min(item[3] for item in group)
            y0 = group[0][4]
            lines.append(_Line(text=text, bold=bold, size=size, x0=x0, y0=y0, is_bullet=is_bullet))

    return lines


def _reorder_for_columns(lines: list[_Line], page_width: float) -> tuple[list[_Line], bool]:
    """Clusters lines by x0 into columns; returns reading order (column-major) and whether a
    real second column was found (vs. e.g. a centred header line being treated as noise)."""
    if not lines:
        return lines, False

    xs = sorted({line.x0 for line in lines})
    gap_threshold = page_width * COLUMN_GAP_RATIO
    clusters: list[list[float]] = [[xs[0]]]
    for x in xs[1:]:
        if x - clusters[-1][-1] > gap_threshold:
            clusters.append([x])
        else:
            clusters[-1].append(x)

    if len(clusters) < 2:
        return sorted(lines, key=lambda line: line.y0), False

    # Guard against false positives: a handful of right-aligned lines (e.g. a date on the same
    # line as a role title in some templates) shouldn't count as a real second column.
    boundaries = [min(cluster) for cluster in clusters]

    def column_of(x: float) -> int:
        col = 0
        for i, boundary in enumerate(boundaries):
            if x >= boundary:
                col = i
        return col

    counts = [0] * len(clusters)
    for line in lines:
        counts[column_of(line.x0)] += 1
    real_columns = [i for i, count in enumerate(counts) if count >= max(3, len(lines) * 0.15)]
    if len(real_columns) < 2:
        return sorted(lines, key=lambda line: line.y0), False

    ordered: list[_Line] = []
    for col in sorted(real_columns):
        col_lines = [line for line in lines if column_of(line.x0) == col]
        ordered.extend(sorted(col_lines, key=lambda line: line.y0))
    return ordered, True


def _looks_like_heading(line: _Line, body_size: float) -> bool:
    if not line.text or line.is_bullet:
        return False
    if contains_date(line.text) or len(line.text) > 50:
        return False
    if line.size >= body_size * 1.15:
        return True
    alpha = [c for c in line.text if c.isalpha()]
    upper_ratio = sum(1 for c in alpha if c.isupper()) / len(alpha) if alpha else 0
    return line.bold and upper_ratio > 0.7


def _looks_like_entry_header(line: _Line) -> bool:
    if not line.text or line.is_bullet:
        return False
    if contains_date(line.text):
        return True
    return len(line.text) <= 100 and line.bold


def parse_pdf(path: str) -> ParseResult:
    document = fitz.open(path)
    all_lines: list[_Line] = []
    multi_column_pages = 0

    for page in document:
        lines = _extract_lines(page)
        ordered, is_multi_column = _reorder_for_columns(lines, page.rect.width)
        if is_multi_column:
            multi_column_pages += 1
        all_lines.extend(ordered)

    sizes = [line.size for line in all_lines if line.size]
    body_size = sorted(sizes)[len(sizes) // 2] if sizes else 10.0  # median as a robust "typical" size

    warnings: list[ParseWarning] = []
    if multi_column_pages:
        warnings.append(
            ParseWarning(code="multi_column_pdf", message="Detected a multi-column layout; reading order was inferred.")
        )

    # --- Contact block: first few non-empty lines before the first heading ---
    name = ""
    email = ""
    phone = ""
    links: list[str] = []
    start_index = 0
    for line in all_lines[:MAX_CONTACT_SCAN_LINES]:
        if _looks_like_heading(line, body_size):
            break
        found_email = EMAIL_RE.search(line.text)
        found_url = URL_RE.findall(line.text)
        found_phone = PHONE_RE.search(line.text) if not found_email else None
        if found_email:
            email = found_email.group(0)
        if found_phone:
            phone = found_phone.group(0)
        links.extend(found_url)
        if not name and not found_email and not found_url and not found_phone:
            name = line.text
        start_index += 1

    contact = Contact(name=name, email=email, phone=phone, location="", links=links)

    sections: list[Section] = []
    current_section: Section | None = None
    current_entry: Entry | None = None
    section_order = 0
    synthetic_paragraph = 0

    def ensure_entry() -> Entry:
        nonlocal current_entry
        if current_entry is None:
            current_entry = Entry(id=_new_id("ent"), title="", org="", location="", start="", end="", bullets=[])
            current_section.entries.append(current_entry)
        return current_entry

    def make_bullet(text: str) -> Bullet:
        nonlocal synthetic_paragraph
        bullet = Bullet(
            id=_new_id("b"),
            text=text,
            anchor={
                "paragraph": synthetic_paragraph,
                "runs": [0],
                "style": "Normal",
                "line_budget_chars": TEMPLATE_LINE_BUDGET_CHARS,
            },
        )
        synthetic_paragraph += 1
        return bullet

    for line in all_lines[start_index:]:
        text = line.text
        if not text:
            continue

        if _looks_like_heading(line, body_size):
            section_order += 1
            current_section = Section(
                id=_new_id("sec"), kind=classify_section_kind(text), heading=text, order=section_order, entries=[]
            )
            sections.append(current_section)
            current_entry = None
            continue

        if current_section is None:
            section_order += 1
            current_section = Section(id=_new_id("sec"), kind="other", heading="", order=section_order, entries=[])
            sections.append(current_section)

        if line.is_bullet or looks_like_bullet_text(text):
            ensure_entry().bullets.append(make_bullet(strip_bullet_glyph(text)))
            continue

        if _looks_like_entry_header(line):
            title, org, location, start, end = split_entry_header(text)
            current_entry = Entry(
                id=_new_id("ent"), title=title, org=org, location=location, start=start, end=end, bullets=[]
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
            continue

        ensure_entry().bullets.append(make_bullet(text))

    return ParseResult(content=ResumeContent(contact=contact, sections=sections), mode="template", warnings=warnings)
