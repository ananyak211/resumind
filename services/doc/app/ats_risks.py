"""ATS structural risk detection (PRD M3-3): tables, images, and header/footer content are
all things many ATS parsers mishandle, but none of them survive into the content JSON that
docx_parser.py produces (tables are walked in reading order, images are simply skipped) - so
Module 3's analysis has to go back to the original file to see them.
"""

from docx import Document
from pydantic import BaseModel


class AtsRisks(BaseModel):
    has_tables: bool
    has_images: bool
    has_header_footer_content: bool


def detect_ats_risks(path: str) -> AtsRisks:
    document = Document(path)

    has_tables = len(document.tables) > 0

    # Inline images only (the common case: Insert > Picture). Floating/anchored images aren't
    # reachable through python-docx's public API - a documented gap, not a silent one.
    has_images = len(document.inline_shapes) > 0

    has_header_footer_content = any(
        (section.header.is_linked_to_previous is False and any(p.text.strip() for p in section.header.paragraphs))
        or (section.footer.is_linked_to_previous is False and any(p.text.strip() for p in section.footer.paragraphs))
        for section in document.sections
    )

    return AtsRisks(has_tables=has_tables, has_images=has_images, has_header_footer_content=has_header_footer_content)
