"""Cover letter rendering (PRD M6-6): "Export DOCX and PDF using the master's font and header
(name, contact)". There's no anchored original to edit in place (a cover letter isn't the
resume), so this always builds fresh, the same way template mode does for resume content.
"""

import io

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt

from app.richtext import parse_inline_runs

DEFAULT_FONT_NAME = "Calibri"
DEFAULT_FONT_SIZE_PT = 11.0
DEFAULT_MARGIN_IN = 1.0


def master_font(original_docx_path: str) -> tuple[str | None, float | None]:
    """Reads the Normal style's font name/size from an original master DOCX, so a cover
    letter can match it (M6-6) instead of guessing. Returns (None, None) for anything that
    isn't a readable DOCX (a PDF-sourced master has no original DOCX to read at all)."""
    try:
        document = Document(original_docx_path)
        normal = document.styles["Normal"]
        name = normal.font.name
        size = normal.font.size.pt if normal.font.size else None
        return name, size
    except Exception:
        return None, None


def render_cover_letter(
    contact_name: str,
    contact_line: str,
    body_paragraphs: list[str],
    font_name: str | None = None,
    font_size_pt: float | None = None,
    margin_in: float = DEFAULT_MARGIN_IN,
) -> bytes:
    """`body_paragraphs` entries may contain the rich-text editor's inline HTML (<strong>/<b>,
    <em>/<i> around plain text - PRD M6-5's "rich-text editor") or just plain text; either way
    each paragraph becomes one or more Word runs with bold/italic set per `parse_inline_runs`."""
    resolved_font = font_name or DEFAULT_FONT_NAME
    resolved_size = font_size_pt or DEFAULT_FONT_SIZE_PT

    document = Document()
    section = document.sections[0]
    section.top_margin = section.bottom_margin = Inches(margin_in)
    section.left_margin = section.right_margin = Inches(margin_in)

    normal = document.styles["Normal"]
    normal.font.name = resolved_font
    normal.font.size = Pt(resolved_size)

    if contact_name:
        name_p = document.add_paragraph()
        name_p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        run = name_p.add_run(contact_name)
        run.bold = True
        run.font.size = Pt(resolved_size + 4)

    if contact_line:
        document.add_paragraph(contact_line)

    document.add_paragraph()  # blank line between header and body

    for paragraph in body_paragraphs:
        runs = parse_inline_runs(paragraph)
        if not runs or not any(r.text.strip() for r in runs):
            continue
        p = document.add_paragraph()
        p.paragraph_format.space_after = Pt(resolved_size * 0.8)
        for run_data in runs:
            run = p.add_run(run_data.text)
            run.bold = run_data.bold
            run.italic = run_data.italic

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
